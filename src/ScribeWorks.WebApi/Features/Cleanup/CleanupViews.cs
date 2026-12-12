using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Cleanup.Contracts;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Vocabulary;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Cleanup;

// Reads the stored clean-up rows as C-CL1 and C-CL3 show them. Clean text shows only in the ready and partial states; a queued, running
// or failed row shows the raw text, even when an earlier run left clean text behind.
[RegisterPerRequest(For = typeof(ICleanupViews))]
public sealed class CleanupViews(
    AppDbContext db, ICurrentUser currentUser, ILlmRouter router, IVocabularyResolver vocabulary, AffectedRecordings affected) : ICleanupViews
{
    public async Task<CleanupView> ViewAsync(Guid recordingId)
    {
        var recording = await db.Recordings.AsNoTracking().SingleAsync(r => r.Id == recordingId);
        var person = await db.Users.AsNoTracking()
            .Where(u => u.Id == currentUser.Id)
            .Select(u => new { u.CleanupAuto, u.CleanupDefaultMode, u.CleanupOpenIn, u.IsAdmin })
            .SingleAsync();
        var row = await db.CleanTranscripts.AsNoTracking().SingleOrDefaultAsync(t => t.RecordingId == recordingId);
        var isOwner = recording.UserId == currentUser.Id;

        var noRowState = row != null ? "" : await NoRowStateAsync(person.CleanupAuto);
        var shown = row is { State: CleanTranscriptState.Ready or CleanTranscriptState.Partial };
        var raw = await RawSegmentsAsync(recordingId);
        var failedParts = shown && row!.State == CleanTranscriptState.Partial ? [.. row.FailedParts.Select(p => CleanupLabels.FailedPart(p, raw))] : new List<FailedPartView>();
        var newWord = shown && row!.State == CleanTranscriptState.Ready && isOwner ? await NewWordAsync(row, recording, raw) : null;

        var segments = shown ? await SegmentsAsync(recordingId, raw) : null;
        return new CleanupView(
            row == null ? noRowState : CleanupLabels.StateName(row.State),
            shown ? CleanupNames.Id(row!.Mode ?? row.RequestedMode) : null,
            CleanupNames.Id(person.CleanupDefaultMode),
            // Without clean text there is nothing to open in clean.
            segments == null ? "raw" : CleanupNames.Id(person.CleanupOpenIn),
            CleanupLabels.Pill(row, noRowState),
            row is { State: CleanTranscriptState.Running } ? Progress(row) : null,
            CleanupBanners.For(row, noRowState, person.CleanupDefaultMode, person.IsAdmin, isOwner, failedParts, newWord),
            shown ? CleanupLabels.Card(row!, recording.RecordedOffset, await VocabularyWordsAsync(recordingId)) : null,
            failedParts,
            CleanupLabels.Modes(person.CleanupDefaultMode),
            segments);
    }

    public async Task<ChangesView?> ChangesAsync(Guid recordingId)
    {
        if (!await HasCleanTextAsync(recordingId))
        {
            return null;
        }
        var clean = await db.CleanSegments.AsNoTracking().Where(s => s.RecordingId == recordingId).ToListAsync();
        return CleanupChanges.Build(await RawSegmentsAsync(recordingId), clean);
    }

    public async Task<IReadOnlyDictionary<int, string>?> CleanTextAsync(Guid recordingId)
    {
        if (!await HasCleanTextAsync(recordingId))
        {
            return null;
        }
        return await db.CleanSegments.AsNoTracking().Where(s => s.RecordingId == recordingId).ToDictionaryAsync(s => s.Index, s => s.Text);
    }

    private Task<bool> HasCleanTextAsync(Guid recordingId)
        => db.CleanTranscripts.AsNoTracking().AnyAsync(t => t.RecordingId == recordingId && (t.State == CleanTranscriptState.Ready || t.State == CleanTranscriptState.Partial));

    private async Task<string> NoRowStateAsync(bool auto)
    {
        if (await router.RouteAsync(LlmTask.Cleanup, null, CancellationToken.None) == null)
        {
            return CleanupStates.NotSetUp;
        }
        return auto ? CleanupStates.None : CleanupStates.Off;
    }

    private static CleanupProgressView Progress(CleanTranscript row)
        => new(row.PartsDone, row.PartsTotal, CleanupLabels.Percent(row), CleanupLabels.PartLabel(row) ?? "");

    private async Task<List<RecordingSegment>> RawSegmentsAsync(Guid recordingId)
        => await db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == recordingId).OrderBy(s => s.Index).ToListAsync();

    private async Task<List<CleanSegmentView>> SegmentsAsync(Guid recordingId, List<RecordingSegment> raw)
    {
        var clean = (await db.CleanSegments.AsNoTracking().Where(s => s.RecordingId == recordingId).ToListAsync()).ToDictionary(c => c.Index);
        // One entry per raw line, in the order the recording page shows them. A line with no clean text (a failed part) shows its raw words.
        return [.. raw.OrderBy(s => s.StartMs).ThenBy(s => s.Index).Select(s => clean.TryGetValue(s.Index, out var c)
            ? new CleanSegmentView(
                c.Index,
                s.StartMs,
                CleanupLabels.Times(s.StartMs),
                c.Text,
                c.ParagraphStart,
                c.KeptRaw,
                [.. c.Fixes.Select(f => new CleanFixView(f.Start, f.End, f.HeardAs, f.WriteAs, f.List == "server" ? "Server vocabulary" : "Your vocabulary"))])
            : new CleanSegmentView(s.Index, s.StartMs, CleanupLabels.Times(s.StartMs), s.Text, false, true, []))];
    }

    private async Task<List<string>> VocabularyWordsAsync(Guid recordingId)
        => await db.VocabularyApplications.AsNoTracking()
            .Where(a => a.RecordingId == recordingId)
            .Join(db.VocabularyTerms, a => a.TermId, t => t.Id, (_, t) => t.WriteAs)
            .OrderBy(w => w)
            .ToListAsync();

    // S13: a form of the owner's merged vocabulary added after this run started, and heard in the raw text. One recording is scanned.
    private async Task<NewWord?> NewWordAsync(CleanTranscript row, Recording recording, List<RecordingSegment> raw)
    {
        if (row.StartedAt is not { } startedAt)
        {
            return null;
        }
        var merged = await vocabulary.ForUserAsync(recording.UserId);
        var forms = merged.Terms.SelectMany(t => t.HeardAs).Distinct().ToList();
        if (forms.Count == 0)
        {
            return null;
        }
        var found = await affected.ForUserAsync(recording.UserId, forms, onlyRecordingId: recording.Id, since: startedAt);
        var text = string.Join('\n', raw.Select(s => s.Text));
        foreach (var term in merged.Terms)
        {
            foreach (var form in term.HeardAs.Where(found.CountsByForm.ContainsKey))
            {
                var count = CleanupBanners.Occurrences(text, form);
                if (count > 0)
                {
                    return new NewWord(term.WriteAs, form, count);
                }
            }
        }
        return null;
    }
}
