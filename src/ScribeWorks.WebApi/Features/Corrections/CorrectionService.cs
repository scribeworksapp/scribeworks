using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Pipeline;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Corrections;

// Saves a correction to both stored texts of a line in one save and logs one row for it (C1), and undoes one.
// The checks come in this order: the owner (404), joined (403 not_joined), audio on the server (409 no_audio), then under the clean-up
// rows lock a running clean-up (409 cleanup_running) and a line that is not what the person saw (409 line_changed). The lock is released
// before the live event goes out, as TranscriptReplace does.
[RegisterPerRequest(For = typeof(ICorrectionService))]
public class CorrectionService(
    ISpeakerGuard guard,
    IRecordingService recordings,
    AppDbContext db,
    ICurrentUser currentUser,
    IImproveTranscription improve,
    ICorrectionKinds kinds,
    ITranscriptionRuns runs,
    CleanupWork cleanupWork,
    TimeProvider clock,
    ILiveEvents live) : ICorrectionService
{
    public const string NOT_JOINED = "not_joined";
    public const string NO_AUDIO = "no_audio";
    public const string CLEANUP_RUNNING = "cleanup_running";
    public const string LINE_CHANGED = "line_changed";
    public const string INVALID_REQUEST = "invalid_request";

    public async Task<CorrectionResultView> CorrectAsync(Guid recordingId, int index, CorrectLineRequest request)
    {
        var recording = await guard.FindAsync(recordingId);
        var view = ParseView(request.View);
        if (request.Text is null || request.ExpectedText is null)
        {
            throw new BadRequestException(INVALID_REQUEST);
        }

        await EnsureMayCorrectAsync(recording);
        (Guid? RowId, WriteAsView? WriteAs) saved;
        await cleanupWork.RowsLock.WaitAsync();
        try
        {
            saved = await SaveAsync(recording, index, view, request);
        }
        finally
        {
            cleanupWork.RowsLock.Release();
        }

        if (saved.RowId is not null)
        {
            await live.ToPersonAsync(recording.UserId, new RecordingChanged(recordingId));
        }

        return new CorrectionResultView(saved.RowId ?? Guid.Empty, await recordings.GetAsync(recordingId), saved.WriteAs);
    }

    public async Task<CorrectionResultView> UndoAsync(Guid recordingId, Guid correctionId)
    {
        var recording = await guard.FindAsync(recordingId);
        Guid undoId;
        await cleanupWork.RowsLock.WaitAsync();
        try
        {
            undoId = await UndoLockedAsync(recording, correctionId);
        }
        finally
        {
            cleanupWork.RowsLock.Release();
        }

        await live.ToPersonAsync(recording.UserId, new RecordingChanged(recordingId));
        return new CorrectionResultView(undoId, await recordings.GetAsync(recordingId), null);
    }

    private static CorrectionView ParseView(string? view) => view?.ToLowerInvariant() switch
    {
        "clean" => CorrectionView.Clean,
        "raw" => CorrectionView.Raw,
        _ => throw new BadRequestException(INVALID_REQUEST),
    };

    private async Task EnsureMayCorrectAsync(Recording recording)
    {
        var userId = UserId;
        if (await improve.CanCorrectAsync(userId, recording))
        {
            return;
        }

        var joined = await improve.IsEnabledAsync() && await db.Users.AsNoTracking().AnyAsync(u => u.Id == userId && u.ImproveTranscriptionSince != null);
        throw joined ? new ConflictException(NO_AUDIO) : new ForbiddenException(NOT_JOINED);
    }

    private async Task<(Guid? RowId, WriteAsView? WriteAs)> SaveAsync(Recording recording, int index, CorrectionView view, CorrectLineRequest request)
    {
        var id = recording.Id;
        var transcript = await db.CleanTranscripts.SingleOrDefaultAsync(t => t.RecordingId == id);
        if (CorrectionWaits.IsCleaning(transcript?.State))
        {
            throw new ConflictException(CLEANUP_RUNNING);
        }

        var raw = await db.RecordingSegments.SingleOrDefaultAsync(s => s.RecordingId == id && s.Index == index);
        var clean = await db.CleanSegments.SingleOrDefaultAsync(c => c.RecordingId == id && c.Index == index);
        var editsClean = view == CorrectionView.Clean && clean != null;
        var current = editsClean ? clean!.Text : raw?.Text ?? string.Empty;
        if (raw is null || !string.Equals(current, request.ExpectedText, StringComparison.Ordinal))
        {
            throw LineChanged(current);
        }

        var text = request.Text.Trim();
        var row = await NewRowAsync(recording, raw, transcript);
        var removes = !text.Any(char.IsLetterOrDigit);
        if (!removes && SameWords(text, current))
        {
            return (null, null);
        }

        row.Kind = kinds.Classify(view, raw.Text, clean?.Text, removes ? string.Empty : text);
        var oldFixes = clean?.Fixes ?? [];
        var keptFixes = oldFixes;
        WriteAsView? writeAs = null;
        if (removes)
        {
            Remove(row, raw, clean);
            keptFixes = [];
        }
        else if (CleanMatch.Apply(raw.Text, clean?.Text, oldFixes, view, current, text) is { } match)
        {
            row.CharStart = match.RawSpan.Start;
            row.RawBefore = match.RawSpan.Before;
            row.RawAfter = match.RawSpan.After;
            row.CleanBefore = match.CleanSpan?.Before;
            row.CleanAfter = match.CleanSpan?.After;
            raw.Text = match.NewRaw;
            if (clean != null)
            {
                clean.Text = match.NewClean ?? throw new InvalidOperationException("A line with clean text has a clean result.");
                clean.Fixes = match.NewFixes;
                keptFixes = match.NewFixes;
            }

            writeAs = kinds.IsWordSwap(row.Kind) ? OfferedRule(view, match) : null;
        }
        else
        {
            ReplaceWholeLine(row, raw, clean, text);
            keptFixes = [];
        }

        await CorrectionSave.DropFromCountsAsync(db, recording.Id, transcript, CorrectionSave.Dropped(oldFixes, keptFixes));
        db.TranscriptCorrections.Add(row);
        recording.Words = await WordsAsync(id, removes ? index : null, null);
        await db.SaveChangesAsync();
        return (row.Id, writeAs);
    }

    // The rule to offer for a swap: the word the raw line had, and the word the line now says. A vocabulary term is one word, so nothing
    // is offered when either side is empty, has more than one word, or they match.
    private static WriteAsView? OfferedRule(CorrectionView view, CleanMatchResult match)
    {
        var heard = match.RawSpan.Before.Trim();
        var write = (view == CorrectionView.Clean && match.CleanSpan is { } clean ? clean.After : match.RawSpan.After).Trim();
        return IsWord(heard) && IsWord(write) && heard != write ? new WriteAsView(heard, write) : null;
    }

    private static bool IsWord(string text) => text.Length > 0 && !text.Any(char.IsWhiteSpace);

    // D25: the line goes from both texts, and the removal row keeps what Undo needs to put it back.
    private void Remove(TranscriptCorrection row, RecordingSegment raw, CleanSegment? clean)
    {
        row.WholeLine = true;
        row.RawBefore = raw.Text;
        row.RawAfter = string.Empty;
        row.CleanBefore = clean?.Text;
        row.CleanAfter = clean is null ? null : string.Empty;
        row.RemovedLineJson = JsonSerializer.Serialize(new RemovedLine(
            raw.StartMs, raw.EndMs, raw.Language, raw.MachineSpeakerId, raw.HandSpeakerId, clean?.ParagraphStart ?? false, clean?.KeptRaw ?? false, clean?.Fixes ?? []));
        db.RecordingSegments.Remove(raw);
        if (clean != null)
        {
            db.CleanSegments.Remove(clean);
        }
    }

    // The words could not be lined up: the whole raw line becomes the new text, and so does the clean line when there is one, marked as raw.
    private static void ReplaceWholeLine(TranscriptCorrection row, RecordingSegment raw, CleanSegment? clean, string text)
    {
        row.WholeLine = true;
        row.RawBefore = raw.Text;
        row.RawAfter = text;
        raw.Text = text;
        if (clean == null)
        {
            return;
        }

        row.CleanBefore = clean.Text;
        row.CleanAfter = text;
        clean.Text = text;
        clean.Fixes = [];
        clean.KeptRaw = true;
    }

    private async Task<Guid> UndoLockedAsync(Recording recording, Guid correctionId)
    {
        var id = recording.Id;
        var target = await db.TranscriptCorrections.SingleOrDefaultAsync(c => c.Id == correctionId && c.RecordingId == id)
            ?? throw new NotFoundException("Correction not found.");
        var transcript = await db.CleanTranscripts.SingleOrDefaultAsync(t => t.RecordingId == id);
        if (CorrectionWaits.IsCleaning(transcript?.State))
        {
            throw new ConflictException(CLEANUP_RUNNING);
        }

        var raw = await db.RecordingSegments.SingleOrDefaultAsync(s => s.RecordingId == id && s.Index == target.SegmentIndex);
        var clean = await db.CleanSegments.SingleOrDefaultAsync(c => c.RecordingId == id && c.Index == target.SegmentIndex);
        if (target.State != CorrectionState.Applied || target.Kind == CorrectionKind.Undo)
        {
            throw LineChanged(raw?.Text ?? string.Empty);
        }

        var undo = await NewRowAsync(recording, raw, transcript, target.SegmentIndex, target.StartMs, target.EndMs);
        if (target.Kind == CorrectionKind.Removed)
        {
            if (raw != null)
            {
                throw LineChanged(raw.Text);
            }

            await BringBackAsync(recording, target, transcript);
        }
        else
        {
            if (raw is null)
            {
                throw LineChanged(string.Empty);
            }

            await UndoSpanAsync(recording, target, raw, clean, transcript);
        }

        target.State = CorrectionState.Undone;
        undo.Kind = CorrectionKind.Undo;
        undo.UndoesId = target.Id;
        undo.CharStart = target.CharStart;
        undo.RawBefore = target.RawAfter;
        undo.RawAfter = target.RawBefore;
        undo.CleanBefore = target.CleanAfter;
        undo.CleanAfter = target.CleanBefore;
        undo.WholeLine = target.WholeLine;
        undo.TranscriptionRunId = target.TranscriptionRunId;
        undo.Language = target.Language;
        db.TranscriptCorrections.Add(undo);
        await db.SaveChangesAsync();
        return undo.Id;
    }

    // A removed line comes back at its index, unless something took the index since.
    private async Task BringBackAsync(Recording recording, TranscriptCorrection target, CleanTranscript? transcript)
    {
        var line = JsonSerializer.Deserialize<RemovedLine>(target.RemovedLineJson ?? throw new InvalidOperationException("A removal row keeps its line."))
            ?? throw new InvalidOperationException("A removal row keeps its line.");
        var machine = await SpeakerOrNullAsync(recording.Id, line.MachineSpeakerId);
        var hand = await SpeakerOrNullAsync(recording.Id, line.HandSpeakerId);
        db.RecordingSegments.Add(new RecordingSegment
        {
            RecordingId = recording.Id,
            Index = target.SegmentIndex,
            StartMs = line.StartMs,
            EndMs = line.EndMs,
            Text = target.RawBefore,
            Language = line.Language,
            MachineSpeakerId = machine,
            HandSpeakerId = hand,
        });
        if (target.CleanBefore is { } cleanText)
        {
            db.CleanSegments.Add(new CleanSegment
            {
                RecordingId = recording.Id, Index = target.SegmentIndex, Text = cleanText, ParagraphStart = line.ParagraphStart, KeptRaw = line.KeptRaw, Fixes = line.Fixes,
            });
            await CorrectionSave.AddToCountsAsync(db, recording.Id, transcript, line.Fixes, clock.GetUtcNow());
        }

        recording.Words = await WordsAsync(recording.Id, null, target.RawBefore);
    }

    private async Task<Guid?> SpeakerOrNullAsync(Guid recordingId, Guid? speakerId)
        => speakerId is { } id && await db.Speakers.AnyAsync(s => s.Id == id && s.RecordingId == recordingId) ? id : null;

    // The raw line must still hold the row's words where it put them; then they are put back in both lines.
    private async Task UndoSpanAsync(Recording recording, TranscriptCorrection target, RecordingSegment raw, CleanSegment? clean, CleanTranscript? transcript)
    {
        var oldFixes = clean?.Fixes ?? [];
        IReadOnlyList<CleanSegmentFix> keptFixes = oldFixes;
        if (target.WholeLine)
        {
            if (raw.Text != target.RawAfter)
            {
                throw LineChanged(raw.Text);
            }

            raw.Text = target.RawBefore;
            if (clean != null && target.CleanBefore is { } before)
            {
                clean.Text = before;
                clean.Fixes = [];
                clean.KeptRaw = before == target.RawBefore;
                keptFixes = [];
            }
        }
        else if (target.RawBefore != target.RawAfter)
        {
            var end = target.CharStart + target.RawAfter.Length;
            if (target.CharStart < 0 || end > raw.Text.Length || string.CompareOrdinal(raw.Text, target.CharStart, target.RawAfter, 0, target.RawAfter.Length) != 0)
            {
                throw LineChanged(raw.Text);
            }

            var restored = string.Concat(raw.Text.AsSpan(0, target.CharStart), target.RawBefore, raw.Text.AsSpan(end));
            if (CleanMatch.Apply(raw.Text, clean?.Text, oldFixes, CorrectionView.Raw, raw.Text, restored) is { } match)
            {
                raw.Text = match.NewRaw;
                if (clean != null)
                {
                    clean.Text = match.NewClean ?? throw new InvalidOperationException("A line with clean text has a clean result.");
                    clean.Fixes = match.NewFixes;
                    keptFixes = match.NewFixes;
                }
            }
            else
            {
                ReplaceWholeLine(new TranscriptCorrection { RawBefore = string.Empty, RawAfter = string.Empty }, raw, clean, restored);
                keptFixes = [];
            }
        }
        else
        {
            // Only the clean line changed: find the words the correction wrote and put the old ones back.
            keptFixes = UndoCleanOnly(target, raw, clean, oldFixes);
        }

        await CorrectionSave.DropFromCountsAsync(db, recording.Id, transcript, CorrectionSave.Dropped(oldFixes, keptFixes));
        recording.Words = await WordsAsync(recording.Id, null, null);
    }

    private static IReadOnlyList<CleanSegmentFix> UndoCleanOnly(TranscriptCorrection target, RecordingSegment raw, CleanSegment? clean, IReadOnlyList<CleanSegmentFix> fixes)
    {
        if (clean == null || target.CleanBefore is not { } before || string.IsNullOrEmpty(target.CleanAfter))
        {
            throw LineChanged(raw.Text);
        }

        var at = NearestOccurrence(clean.Text, target.CleanAfter, target.CharStart);
        if (at < 0)
        {
            throw LineChanged(raw.Text);
        }

        var end = at + target.CleanAfter.Length;
        var delta = before.Length - target.CleanAfter.Length;
        clean.Text = string.Concat(clean.Text.AsSpan(0, at), before, clean.Text.AsSpan(end));
        var kept = fixes.Where(f => f.End <= at || f.Start >= end).Select(f => f.Start >= end ? f with { Start = f.Start + delta, End = f.End + delta } : f).ToList();
        clean.Fixes = kept;
        return kept;
    }

    private static int NearestOccurrence(string text, string words, int near)
    {
        var best = -1;
        for (var at = text.IndexOf(words, StringComparison.Ordinal); at >= 0; at = text.IndexOf(words, at + 1, StringComparison.Ordinal))
        {
            if (best < 0 || Math.Abs(at - near) < Math.Abs(best - near))
            {
                best = at;
            }
        }

        return best;
    }

    // Everything of the row that does not depend on the change: who, when, which transcription and clean-up, and the line's times and language.
    private async Task<TranscriptCorrection> NewRowAsync(Recording recording, RecordingSegment? raw, CleanTranscript? transcript, int index = -1, long startMs = 0, long endMs = 0)
    {
        var run = await runs.LatestAsync(recording.Id) ?? throw new InvalidOperationException("A recording always has a transcription run.");
        return new TranscriptCorrection
        {
            Id = Guid.NewGuid(),
            RecordingId = recording.Id,
            UserId = UserId,
            At = await NextAtAsync(recording.Id),
            SegmentIndex = raw?.Index ?? index,
            StartMs = raw?.StartMs ?? startMs,
            EndMs = raw?.EndMs ?? endMs,
            RawBefore = string.Empty,
            RawAfter = string.Empty,
            TranscriptionRunId = run.Id,
            CleanupMode = transcript?.Mode,
            CleanupModel = transcript?.ModelName,
            Language = raw?.Language ?? recording.Language,
        };
    }

    // Strictly after the recording's latest row, so the order rows were saved in is never in doubt, whatever the clock does.
    private async Task<DateTimeOffset> NextAtAsync(Guid recordingId)
    {
        var now = clock.GetUtcNow();
        var last = await db.TranscriptCorrections.AsNoTracking().Where(c => c.RecordingId == recordingId).OrderByDescending(c => c.At).Select(c => (DateTimeOffset?)c.At).FirstOrDefaultAsync();
        return last is { } earlier && now <= earlier ? earlier.AddTicks(1) : now;
    }

    private async Task<int> WordsAsync(Guid recordingId, int? withoutIndex, string? extraLine)
    {
        var lines = await db.RecordingSegments.Where(s => s.RecordingId == recordingId).ToListAsync();
        var texts = lines.Where(s => s.Index != withoutIndex).Select(s => s.Text).ToList();
        if (extraLine != null)
        {
            texts.Add(extraLine);
        }

        return RecordingLabels.Words(texts);
    }

    // Whitespace runs do not count as a change.
    private static bool SameWords(string a, string b)
        => string.Join(' ', a.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)) == string.Join(' ', b.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

    private static ConflictException LineChanged(string currentText) => new(LINE_CHANGED, new LineChangedResponse(LINE_CHANGED, currentText));

    private Guid UserId => currentUser.Id ?? throw new InvalidOperationException("A recording is always reached by a signed-in person.");
}
