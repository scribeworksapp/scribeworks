using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Summaries.Pipeline;

// Runs the job queued on one recording: the person's mode, Detect when it is on, the engine with saved parts, and the writes.
// The summary row is the job's progress, so every step is saved as it happens. A failed call to the model is tried again
// twice by itself (a failure after a part has finished is a new one); after that the job is Failed in plain words and the
// finished parts stay, so Try again resumes at the first part without notes.
//
// The template columns on the row name what the job in hand uses. A failed job keeps them, so its saved parts are only
// resumed when the same template (and version) is picked again; a failed regenerate never touches the current version.
[RegisterPerRequest(For = typeof(ISummaryJobRunner))]
public sealed class SummaryJobRunner(
    AppDbContext db,
    ILlmSettings settings,
    ILlmRouter router,
    ITemplateCatalog templates,
    IDetector detector,
    ISummaryEngine engine,
    TimeProvider clock) : ISummaryJobRunner
{
    private const int RETRIES = 2;

    public async Task RunAsync(Guid recordingId, CancellationToken cancellationToken)
    {
        var summary = await db.Summaries.SingleOrDefaultAsync(s => s.RecordingId == recordingId, cancellationToken);
        if (summary == null)
        {
            return;
        }

        var recording = await db.Recordings.SingleAsync(r => r.Id == recordingId, cancellationToken);
        var setup = await settings.GetAsync(cancellationToken);
        var segments = await SegmentsWithSpeakers.LoadAsync(db, recording, cancellationToken);
        var picked = summary.OverrideProviderId is { } pickedProvider && summary.OverrideModelId is { } pickedModel
            ? new ModelRef(pickedProvider, pickedModel)
            : null;
        var route = await router.RouteAsync(LlmTask.Summary, picked, cancellationToken);
        if (route == null)
        {
            await FailAsync(
                summary,
                picked == null
                    ? "Summaries aren't set up on this server. An admin can add a language model in Settings."
                    : "The model picked for this summary isn't available any more. Pick another.",
                cancellationToken);
            return;
        }

        if (segments.Count == 0)
        {
            await FailAsync(summary, "This recording has no transcript to summarise.", cancellationToken);
            return;
        }

        var transcript = new TranscriptInput(recording.Title, recording.Language, recording.DurationMs, segments);
        var run = new LlmRun(Guid.NewGuid(), recordingId, LlmTask.Summary, picked == null ? LlmCallKind.Run : LlmCallKind.Regenerate, summary.RequestedByUserId);
        summary.StartedAt = clock.GetUtcNow();
        summary.Position = null;
        summary.Error = null;
        try
        {
            var chosen = await ChooseAsync(summary, recording.UserId, setup, route, run, transcript, cancellationToken);
            if (chosen != null)
            {
                await SummariseAsync(summary, chosen, transcript, route, run, cancellationToken);
            }
        }
        catch (LlmFailureException failure)
        {
            await FailAsync(summary, await WithPartsKeptAsync(summary, failure.Failure.Message, cancellationToken), cancellationToken);
        }
    }

    // Null when the job was failed here because the template asked for is gone.
    private async Task<Chosen?> ChooseAsync(Summary summary, Guid userId, LlmSetup setup, TaskRoute route, LlmRun run, TranscriptInput transcript, CancellationToken cancellationToken)
    {
        if (summary.RequestedTemplateId is { } requestedId)
        {
            if (await templates.FindAsync(requestedId, userId, cancellationToken) is { } requested)
            {
                return new Chosen(requested, null, null);
            }

            await FailAsync(summary, "The template picked for this summary isn't available any more. Pick another.", cancellationToken);
            return null;
        }

        var user = await db.Users.SingleAsync(u => u.Id == userId, cancellationToken);
        var mode = user.SummaryMode ?? setup.DefaultMode;
        var fixedId = user.SummaryMode == null ? setup.DefaultTemplateId : user.SummaryTemplateId;
        if (mode == SummaryMode.Fixed && fixedId is { } id && await templates.FindAsync(id, userId, cancellationToken) is { } fixedTemplate)
        {
            return new Chosen(fixedTemplate, null, null);
        }

        return await DetectAsync(summary, userId, route, run, transcript, cancellationToken);
    }

    private async Task<Chosen> DetectAsync(Summary summary, Guid userId, TaskRoute route, LlmRun run, TranscriptInput transcript, CancellationToken cancellationToken)
    {
        var usable = await templates.UsableByAsync(userId, cancellationToken);
        var candidates = usable.Where(t => t.InDetect).ToList();
        if (candidates.Count == 0)
        {
            return new Chosen(await templates.GetGeneralAsync(cancellationToken), null, null);
        }

        var sample = DetectSample.Take(transcript);
        summary.State = SummaryState.Detecting;
        summary.SampleFromMs = sample.FromMs;
        summary.SampleToMs = sample.ToMs;
        await SaveAsync(summary, cancellationToken);

        var result = await WithRetriesAsync(
            () => detector.DetectAsync(transcript, [.. candidates.Select(c => new DetectCandidate(c.Id, c.Name, c.WhenToUse))], route, run, cancellationToken),
            () => false);
        var choice = DetectChoice.Decide(result, candidates, await templates.GetGeneralAsync(cancellationToken));
        return new Chosen(choice.Template, choice, result);
    }

    private async Task SummariseAsync(Summary summary, Chosen chosen, TranscriptInput transcript, TaskRoute route, LlmRun run, CancellationToken cancellationToken)
    {
        var template = chosen.Template;
        var resume = summary.TemplateId == template.Id && summary.TemplateVersion == template.Version;
        if (!resume)
        {
            db.SummaryParts.RemoveRange(await db.SummaryParts.Where(p => p.RecordingId == summary.RecordingId).ToListAsync(cancellationToken));
            summary.PartsTotal = 0;
        }

        Apply(summary, chosen);
        summary.State = SummaryState.Summarising;
        var saver = new PartSaver(db, summary, clock);
        summary.PartsDone = (await saver.SavedAsync(cancellationToken)).Count;
        await SaveAsync(summary, cancellationToken);

        var result = await WithRetriesAsync(
            async () => await engine.SummariseAsync(template, transcript, route, run, await saver.SavedAsync(cancellationToken), saver, cancellationToken),
            saver.TakeProgress);

        var now = clock.GetUtcNow();
        summary.LatestVersionNumber++;
        db.SummaryVersions.Add(new SummaryVersion
        {
            RecordingId = summary.RecordingId,
            Number = summary.LatestVersionNumber,
            Markdown = result.Markdown,
            Kind = SummaryVersionKind.Generated,
            TemplateId = template.Id,
            TemplateName = template.Name,
            TemplateVersion = template.Version,
            Detected = summary.Detected,
            Model = result.MadeBy.Ref.ModelId,
            Host = result.MadeBy.Endpoint.Host,
            RunId = run.RunId,
            Parts = result.Parts,
            SuggestedTitle = result.SuggestedTitle,
            ByUserId = summary.RequestedByUserId,
            MadeAt = now,
        });
        db.SummaryParts.RemoveRange(await db.SummaryParts.Where(p => p.RecordingId == summary.RecordingId).ToListAsync(cancellationToken));
        summary.CurrentVersionNumber = summary.LatestVersionNumber;
        summary.State = SummaryState.Ready;
        await SaveAsync(summary, cancellationToken);
    }

    // What the job in hand uses, and what Detect found when it chose.
    private static void Apply(Summary summary, Chosen chosen)
    {
        summary.TemplateId = chosen.Template.Id;
        summary.TemplateName = chosen.Template.Name;
        summary.TemplateVersion = chosen.Template.Version;
        var detect = chosen.Detect;
        summary.Detected = detect?.Detected ?? false;
        summary.NotSure = detect?.NotSure ?? false;
        summary.DetectConfidence = chosen.Result?.Confidence;
        summary.DetectTopTemplateId = detect?.NotSure == true ? detect.Top.Id : null;
        summary.DetectTopTemplateName = detect?.NotSure == true ? detect.Top.Name : null;
        summary.RunnerUpTemplateId = detect?.RunnerUp?.Id;
        summary.RunnerUpTemplateName = detect?.RunnerUp?.Name;
        summary.RunnerUpConfidence = chosen.Result?.RunnerUpConfidence;
        if (detect == null)
        {
            summary.SampleFromMs = null;
            summary.SampleToMs = null;
        }
    }

    // Calls again after a failure, up to RETRIES times in a row. A failure that follows progress (a part finished since the
    // last one) starts the count again, so a part is only given up on after it alone has failed three times.
    private static async Task<T> WithRetriesAsync<T>(Func<Task<T>> call, Func<bool> madeProgress)
    {
        var failures = 0;
        while (true)
        {
            try
            {
                return await call();
            }
            catch (LlmFailureException)
            {
                failures = madeProgress() ? 1 : failures + 1;
                if (failures > RETRIES)
                {
                    throw;
                }
            }
        }
    }

    private async Task FailAsync(Summary summary, string error, CancellationToken cancellationToken)
    {
        summary.State = SummaryState.Failed;
        summary.Position = null;
        summary.Error = error;
        await SaveAsync(summary, cancellationToken);
    }

    private async Task<string> WithPartsKeptAsync(Summary summary, string message, CancellationToken cancellationToken)
    {
        var kept = await db.SummaryParts
            .Where(p => p.RecordingId == summary.RecordingId)
            .Select(p => p.Index + 1)
            .OrderBy(n => n)
            .ToListAsync(cancellationToken);
        return kept.Count switch
        {
            0 => message,
            1 => $"{message} Part {kept[0]} is kept.",
            2 => $"{message} Parts {kept[0]} and {kept[1]} are kept.",
            _ => $"{message} Parts {kept[0]} to {kept[^1]} are kept.",
        };
    }

    private async Task SaveAsync(Summary summary, CancellationToken cancellationToken)
    {
        summary.UpdatedAt = clock.GetUtcNow();
        await db.SaveChangesAsync(cancellationToken);
    }

    private sealed record Chosen(TemplateSpec Template, DetectChoice? Detect, DetectResult? Result);
}
