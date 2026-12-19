using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Corrections;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Summaries.Contracts;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Pipeline;
using ScribeWorks.WebApi.Features.Tags;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Summaries;

// Builds C1 and the list pill from the summary rows. State is the running job's phase while the content is the current version (SCR-153 D2).
// "No summary yet", "not set up" and "too short" are worked out here and never stored.
// AG0009 asks for fields rather than the whole accessor; the accessor is how the copy link learns the address the person used.
#pragma warning disable AG0009
[RegisterPerRequest(For = typeof(ISummaryViews))]
public class SummaryViews(AppDbContext db, ICurrentUser currentUser, ILlmRouter router, TimeProvider clock, IHttpContextAccessor http, IImproveTranscription improve, IRecordingTags tags) : ISummaryViews
{
    public async Task<SummaryCardView> CardAsync(Guid recordingId)
    {
        var recording = await db.Recordings.AsNoTracking().SingleOrDefaultAsync(r => r.Id == recordingId)
            ?? throw new NotFoundException("Recording not found.");
        var summary = await db.Summaries.AsNoTracking().SingleOrDefaultAsync(s => s.RecordingId == recordingId);
        var isAdmin = await IsAdminAsync();
        var card = summary == null
            ? await EmptyCardAsync(recording, isAdmin)
            : await CardOfAsync(recording, summary, isAdmin);
        // Only the owner sees tags, in every state; anyone else gets null (Q3).
        return currentUser.Id == recording.UserId
            ? card with { Tags = (await tags.ForAsync([recordingId]))[recordingId] }
            : card;
    }

    public async Task<IReadOnlyDictionary<Guid, SummaryRowView>> RowSummariesAsync(IReadOnlyCollection<Guid> recordingIds)
    {
        var summaries = await db.Summaries.AsNoTracking().Where(s => recordingIds.Contains(s.RecordingId)).ToListAsync();
        var edited = (await db.SummaryVersions.AsNoTracking()
                .Where(v => recordingIds.Contains(v.RecordingId) && v.Kind == SummaryVersionKind.Edited)
                .Select(v => new { v.RecordingId, v.Number })
                .ToListAsync())
            .ToLookup(v => v.RecordingId, v => v.Number);
        var words = await SpeechLengths.ForAsync(db, recordingIds);
        var byRecording = summaries.ToDictionary(s => s.RecordingId);
        return recordingIds.Distinct().ToDictionary(id => id, id =>
        {
            if (!byRecording.TryGetValue(id, out var summary))
            {
                return new SummaryRowView("none", words.TryGetValue(id, out var count) && count < SummaryLabels.TOO_SHORT_WORDS ? "Too short" : "None");
            }
            if (summary.State == SummaryState.Failed)
            {
                return new SummaryRowView("failed", "Failed");
            }
            if (summary.CurrentVersionNumber is { } number)
            {
                var name = summary.TemplateName ?? "Summary";
                return new SummaryRowView("has", edited[id].Contains(number) ? $"{name} · edited" : name);
            }
            return SummaryLabels.IsRunning(summary.State)
                ? new SummaryRowView("running", SummaryLabels.RunningPill(summary.State, summary.PartsDone, summary.PartsTotal))
                : new SummaryRowView("none", "None");
        });
    }

    private async Task<SummaryCardView> EmptyCardAsync(Recording recording, bool isAdmin)
    {
        if (await router.RouteAsync(LlmTask.Summary, null, CancellationToken.None) == null)
        {
            var detail = isAdmin
                ? "Summaries need a language model. Add an OpenAI-compatible endpoint (OpenRouter, OpenAI, Ollama or llama.cpp) and every recording gets an overview, key points, decisions and action items."
                : $"Summaries aren't set up on this server. {await AdminNameAsync()} can turn them on in Settings.";
            return Bare(SummaryStates.NotSetUp, "Summaries aren't set up", detail, isAdmin);
        }
        var speech = (await SpeechLengths.ForAsync(db, [recording.Id])).GetValueOrDefault(recording.Id);
        return speech < SummaryLabels.TOO_SHORT_WORDS
            ? Bare(SummaryStates.TooShort, "Too short", $"{speech} words. The transcript says it all.", false)
            : Bare(SummaryStates.None, "No summary yet", null, false);
    }

    private async Task<SummaryCardView> CardOfAsync(Recording recording, Summary summary, bool isAdmin)
    {
        var offset = recording.RecordedOffset;
        var versions = await db.SummaryVersions.AsNoTracking().Where(v => v.RecordingId == summary.RecordingId).OrderBy(v => v.Number).ToListAsync();
        var current = versions.SingleOrDefault(v => v.Number == summary.CurrentVersionNumber);
        var running = SummaryLabels.IsRunning(summary.State);
        var failed = summary.State == SummaryState.Failed;
        var manyParts = summary.PartsTotal > 1;
        var template = summary.TemplateId != null && summary.TemplateName != null
            ? new SummaryTemplateRef(summary.TemplateId.Value, summary.TemplateName, SummaryLabels.TemplateLabel(summary.TemplateName, summary.Detected, summary.NotSure))
            : null;
        var parsed = current == null ? null : await WithOwnerSpeakersAsync(recording, SummaryMarkdownParser.Parse(current.Markdown));
        var title = recording.Title;
        var copyText = current == null || parsed == null
            ? null
            : SummaryCopyText.Markdown(
                title,
                $"{recording.RecordedAt.ToOffset(offset):ddd d MMM yyyy, HH:mm} · {RecordingLabels.Length(recording.DurationMs)} · {template?.Name ?? current.TemplateName ?? "Summary"} summary",
                SummaryCopyText.FirstHeading(current.Markdown),
                parsed,
                LinkTo(recording.Id));

        return new SummaryCardView(
            SummaryLabels.StateName(summary.State),
            SummaryLabels.StateLabel(summary.State, summary.PartsDone, summary.PartsTotal),
            DetailOf(summary),
            (running || failed) && manyParts ? summary.PartsDone : null,
            (running || failed) && manyParts ? summary.PartsTotal : null,
            running ? SummaryLabels.POLL_MS : null,
            template,
            current != null && summary.NotSure ? NotSureOf(summary) : null,
            running && current != null ? await RegeneratingAsync(summary) : null,
            current?.Kind == SummaryVersionKind.Edited ? $"Edited by hand · {SummaryLabels.Moment(current.MadeAt, offset)}" : null,
            current == null ? null : $"Made {SummaryLabels.Moment(current.MadeAt, offset)}",
            current != null && await OlderTemplateVersionAsync(summary, current),
            failed ? summary.Error ?? "The summary could not be made." : null,
            isAdmin && failed,
            parsed?.Overview,
            parsed?.Sections ?? [],
            current?.Markdown,
            copyText,
            current == null ? null : DetailsOf(recording, summary, versions, current, template),
            SuggestionOf(recording, summary, current),
            current != null && await TranscriptChangedAsync(recording, current),
            null);
    }

    // D4, W9: the owner's own correction saved after this version was made. Only the owner sees it, and only while the server switch is on
    // and they are joined; having no audio for this recording does not matter. A correction counts while its words are in the text
    // (applied, or cut by a split: D36); a detached one left with Transcribe again, which queues a new summary. Restored rows are not
    // the person's own. An undo counts only when it undoes a correction made before the summary, so a correction made and undone
    // after the summary leaves nothing to say.
    private async Task<bool> TranscriptChangedAsync(Recording recording, SummaryVersion current)
    {
        if (currentUser.Id != recording.UserId
            || !await improve.IsEnabledAsync()
            || !await db.Users.AsNoTracking().AnyAsync(u => u.Id == recording.UserId && u.ImproveTranscriptionSince != null))
        {
            return false;
        }
        var madeAt = current.MadeAt;
        return await db.TranscriptCorrections.AsNoTracking().AnyAsync(c =>
            c.RecordingId == recording.Id
            && c.At > madeAt
            && (c.Kind == CorrectionKind.Undo
                ? db.TranscriptCorrections.Any(t => t.Id == c.UndoesId && t.At <= madeAt)
                : c.Kind != CorrectionKind.Restored && (c.State == CorrectionState.Applied || c.State == CorrectionState.Cut)));
    }

    // D18-D19: the model's title, only for a Ready summary on a recording nobody has renamed, until Not now. A title that
    // matches the current one says nothing new.
    private static string? SuggestionOf(Recording recording, Summary summary, SummaryVersion? current)
    {
        var suggestion = current?.SuggestedTitle?.Trim();
        return summary.State == SummaryState.Ready
            && recording.TitleChangedAt == null
            && !summary.TitleSuggestionDismissed
            && !string.IsNullOrEmpty(suggestion)
            && !string.Equals(suggestion, recording.Title.Trim(), StringComparison.OrdinalIgnoreCase)
            ? suggestion
            : null;
    }

    // D6: an owner is a speaker when it equals the current label of one of the recording's speakers, so merges follow
    // (the merged label resolves to the target) and a rename after the summary matches only after a regenerate.
    private async Task<ParsedSummary> WithOwnerSpeakersAsync(Recording recording, ParsedSummary parsed)
    {
        if (!parsed.Sections.Any(s => s.Items.Any(i => i.Owner != null)))
        {
            return parsed;
        }
        var speakers = await db.Speakers.AsNoTracking().Where(s => s.RecordingId == recording.Id).ToDictionaryAsync(s => s.Id);
        var labelled = speakers.Values.Where(s => s.RemovedAt == null).OrderBy(s => s.CreatedAt).ThenBy(s => s.Number).ToList();
        Guid? Match(string? owner) => owner == null
            ? null
            : EffectiveSpeakers.Resolve(
                labelled.FirstOrDefault(s => string.Equals(SpeakerLabel.Of(s).Trim(), owner.Trim(), StringComparison.OrdinalIgnoreCase))?.Id,
                speakers);
        return parsed with
        {
            Sections = [.. parsed.Sections.Select(section => section with { Items = [.. section.Items.Select(item => item with { OwnerSpeakerId = Match(item.Owner) })] })],
        };
    }

    private string? DetailOf(Summary summary)
    {
        if (summary.State == SummaryState.Queued)
        {
            return SummaryLabels.QueuedDetail(summary.Position);
        }
        if (summary.State == SummaryState.Detecting)
        {
            return summary.SampleFromMs != null && summary.SampleToMs != null ? $"Reading {SummaryLabels.SampleRange(summary.SampleFromMs.Value, summary.SampleToMs.Value)}" : null;
        }
        if (summary.State == SummaryState.Summarising)
        {
            var started = SummaryLabels.StartedAgo(summary.StartedAt, clock.GetUtcNow());
            return summary.TemplateName == null ? started : $"{summary.TemplateName} · {char.ToLowerInvariant(started[0])}{started[1..]}";
        }
        return null;
    }

    private async Task<string> RegeneratingAsync(Summary summary)
    {
        var name = summary.RequestedTemplateId == null
            ? null
            : await db.SummaryTemplates.AsNoTracking().Where(t => t.Id == summary.RequestedTemplateId).Select(t => t.Name).SingleOrDefaultAsync();
        return $"Making a new summary{(name == null ? "" : $" with {name}")}. The current one stays until it's ready.";
    }

    // S22: "It looked like a Meeting (48%) or a 1:1 (41%), so this summary uses General." with a button for each. The best guess and the runner-up are
    // each named only when the row has them; a row from before the top choice was stored names the runner-up alone.
    private static NotSureView NotSureOf(Summary summary)
    {
        var guesses = new List<string>();
        var choices = new List<NotSureChoice>();
        if (summary.DetectTopTemplateId is { } topId && summary.DetectTopTemplateName is { } topName)
        {
            guesses.Add(Guess(topName, summary.DetectConfidence));
            choices.Add(new NotSureChoice(topId, $"Use {topName}"));
        }
        if (summary.RunnerUpTemplateId is { } id && summary.RunnerUpTemplateName is { } name)
        {
            guesses.Add(Guess(name, summary.RunnerUpConfidence));
            choices.Add(new NotSureChoice(id, $"Use {name}"));
        }
        var message = guesses.Count == 0
            ? "It wasn't sure which kind of recording this was, so this summary uses General."
            : $"It looked like {string.Join(" or ", guesses)}, so this summary uses General.";
        return new NotSureView(message, choices);
    }

    private static string Guess(string name, int? confidence)
    {
        var article = "aeiou".Contains(char.ToLowerInvariant(name[0])) ? "an" : "a";
        return confidence == null ? $"{article} {name}" : $"{article} {name} ({confidence}%)";
    }

    private async Task<bool> OlderTemplateVersionAsync(Summary summary, SummaryVersion current)
    {
        var templateId = current.TemplateId ?? summary.TemplateId;
        var version = current.TemplateVersion ?? summary.TemplateVersion;
        if (templateId == null || version == null)
        {
            return false;
        }
        var now = await db.SummaryTemplates.AsNoTracking().Where(t => t.Id == templateId).Select(t => (int?)t.Version).SingleOrDefaultAsync();
        return now > version;
    }

    private static SummaryDetailsView DetailsOf(Recording recording, Summary summary, IReadOnlyList<SummaryVersion> versions, SummaryVersion current, SummaryTemplateRef? template)
    {
        // Model, host and parts belong to the text the model wrote, so a hand edit shows the generated version it grew from.
        var written = versions.LastOrDefault(v => v.Number <= current.Number && v.Kind == SummaryVersionKind.Generated);
        return new SummaryDetailsView(
            template?.Label ?? current.TemplateName ?? "Unknown",
            DetectedLabel(summary),
            summary.RunnerUpTemplateName != null && summary.RunnerUpConfidence != null ? $"{summary.RunnerUpTemplateName} · {summary.RunnerUpConfidence}%" : null,
            summary.SampleFromMs != null && summary.SampleToMs != null ? SummaryLabels.SampleRead(summary.SampleFromMs.Value, summary.SampleToMs.Value, recording.DurationMs) : null,
            $"{SummaryLabels.Moment(current.MadeAt, recording.RecordedOffset)} · {SummaryLabels.HowMade(versions, current)}",
            written?.Model ?? "Not recorded",
            written?.Host == null ? "Not recorded" : $"{written.Host} · text only",
            SummaryLabels.PartsLabel(written?.Parts ?? 1),
            versions.Count.ToString(CultureInfo.InvariantCulture));
    }

    private static string? DetectedLabel(Summary summary)
    {
        if (summary.DetectConfidence == null)
        {
            return null;
        }
        if (summary.NotSure)
        {
            return $"Not sure · {summary.DetectConfidence}%";
        }
        return summary.Detected ? $"{summary.TemplateName} · {summary.DetectConfidence}% sure" : null;
    }

    private static SummaryCardView Bare(string state, string label, string? detail, bool canSetUp)
        => new(state, label, detail, null, null, null, null, null, null, null, null, false, null, canSetUp, null, [], null, null, null, null, false, null);

    private string? LinkTo(Guid recordingId)
        => http.HttpContext?.Request is { } request ? $"{request.Scheme}://{request.Host}/recordings/{recordingId}" : null;

    private async Task<bool> IsAdminAsync()
    {
        var userId = currentUser.Id;
        return userId != null && await db.Users.AsNoTracking().AnyAsync(u => u.Id == userId && u.IsAdmin);
    }

    private async Task<string> AdminNameAsync()
    {
        var name = await db.Users.AsNoTracking()
            .Where(u => u.IsAdmin && u.State == UserState.Approved)
            .OrderBy(u => u.CreatedAt)
            .Select(u => u.Name)
            .FirstOrDefaultAsync();
        return name == null ? "Your admin" : $"{name}, your admin,";
    }
}
