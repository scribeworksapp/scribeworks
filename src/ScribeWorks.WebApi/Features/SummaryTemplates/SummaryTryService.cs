using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Summaries.Pipeline;
using ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.SummaryTemplates;

// W15 Try it: runs the summary engine once with the template as typed, on one of the caller's recordings, and stores nothing.
[RegisterPerRequest(For = typeof(ISummaryTryService))]
public sealed class SummaryTryService(
    AppDbContext db,
    ICurrentUser currentUser,
    ILlmRouter router,
    ISummaryEngine engine,
    TimeProvider clock) : ISummaryTryService
{
    public async Task<TryTemplateResponse> TryAsync(TryTemplateRequest request)
    {
        var userId = currentUser.Id ?? throw new InvalidOperationException("Try it is always reached by a signed-in person.");
        var input = TemplateInput.From(request.Template);

        var recording = await db.Recordings.AsNoTracking()
            .SingleOrDefaultAsync(r => r.Id == request.RecordingId && r.UserId == userId && r.DeletedAt == null)
            ?? throw new NotFoundException("Recording not found.");
        var route = await router.RouteAsync(LlmTask.Summary, null, CancellationToken.None);
        if (route == null)
        {
            throw new ConflictException(await NotSetUpMessageAsync(userId));
        }
        var segments = await SegmentsWithSpeakers.LoadAsync(db, recording, CancellationToken.None);
        if (segments.Count == 0)
        {
            throw new BadRequestException("That recording has no transcript to try the template on.", "recordingId");
        }

        var template = new TemplateSpec(Guid.Empty, input.Name, 0, input.WhenToUse, input.Instructions, input.InDetect, [.. input.Sections.Select(s => new Summaries.Engine.TemplateSection(s.Heading, s.Instruction))]);
        var started = clock.GetTimestamp();
        EngineResult result;
        try
        {
            result = await engine.SummariseAsync(
                template,
                new TranscriptInput(recording.Title, recording.Language, recording.DurationMs, segments),
                route,
                new LlmRun(Guid.NewGuid(), recording.Id, LlmTask.Summary, LlmCallKind.Test, userId),
                [],
                new Progress<PartProgress>(),
                CancellationToken.None);
        }
        catch (LlmFailureException failure)
        {
            throw new ConflictException(failure.Failure.Message);
        }
        var took = clock.GetElapsedTime(started);

        return new TryTemplateResponse(
            Sections(SummaryMarkdownParser.Parse(result.Markdown), input.Sections[0].Heading),
            string.Create(CultureInfo.InvariantCulture, $"Took {took.TotalSeconds:0.0} s"),
            result.Parts == 1 ? "1 part" : $"{result.Parts} parts");
    }

    // The overview paragraph the parser lifts out of the first section goes back under that section's heading.
    private static List<TrySectionView> Sections(ParsedSummary parsed, string firstHeading)
    {
        var sections = parsed.Sections.Select(s => new TrySectionView(s.Heading, [.. s.Items.Select(ItemOf)])).ToList();
        if (parsed.Overview != null)
        {
            var overview = new TryItemView(parsed.Overview, null, false, null, null);
            var index = sections.FindIndex(s => s.Heading == firstHeading);
            if (index == 0)
            {
                sections[0] = sections[0] with { Items = [overview, .. sections[0].Items] };
            }
            else
            {
                sections.Insert(0, new TrySectionView(firstHeading, [overview]));
            }
        }
        return sections;
    }

    private static TryItemView ItemOf(Summaries.Contracts.SummaryItemView item) => new(item.Text, item.Owner, item.NoOwnerSaid, item.AtMs, item.AtLabel);

    // The words of S13 (admin) and S14 (everyone else).
    private async Task<string> NotSetUpMessageAsync(Guid userId)
    {
        if (await db.Users.AsNoTracking().AnyAsync(u => u.Id == userId && u.IsAdmin))
        {
            return "Summaries need a language model. Add an OpenAI-compatible endpoint (OpenRouter, OpenAI, Ollama or llama.cpp) in Settings › Summaries, and Try it can run.";
        }
        var adminName = await db.Users.AsNoTracking()
            .Where(u => u.IsAdmin && u.State == UserState.Approved)
            .OrderBy(u => u.CreatedAt)
            .Select(u => u.Name)
            .FirstOrDefaultAsync();
        return adminName == null
            ? "Summaries aren't set up on this server. An admin can turn them on in Settings."
            : $"Summaries aren't set up on this server. {adminName}, your admin, can turn them on in Settings.";
    }
}
