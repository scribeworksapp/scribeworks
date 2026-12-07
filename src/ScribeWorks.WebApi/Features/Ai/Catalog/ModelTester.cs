using System.Globalization;
using System.Text;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.Labels;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Summaries.Pipeline;
using ScribeWorks.WebApi.Features.Vocabulary;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Ai.Catalog;

// W10 Test: runs the task's real prompt on the first few minutes of one of the admin's recordings, on the picked model with no
// fallback, and shows the answer with its time and cost. Only that piece of transcript text goes to the model, as in a real run.
[RegisterPerRequest(For = typeof(IModelTester))]
public sealed class ModelTester(
    AppDbContext db,
    ICurrentUser currentUser,
    ILlmRouter router,
    IRoutedCompletion completion,
    ITemplateCatalog templates,
    IVocabularyResolver vocabulary,
    TimeProvider clock) : IModelTester
{
    private const int SAMPLE_CHARACTERS = 8_000;
    private const string CLEANUP = "cleanup";

    public Task<IReadOnlyList<SampleRecordingView>> SamplesAsync() => SampleRecordings.ListAsync(db, UserId);

    public async Task<ModelTestView> TestAsync(ModelTestRequest request)
    {
        var model = await router.ResolveAsync(new ModelRef(request.Model.ProviderId, request.Model.ModelId), CancellationToken.None)
            ?? throw new BadRequestException("unknown_model", "model");
        var recording = await db.Recordings.AsNoTracking()
            .SingleOrDefaultAsync(r => r.Id == request.RecordingId && r.UserId == UserId && r.DeletedAt == null)
            ?? throw new NotFoundException("not_found");
        var segments = Piece(await SegmentsWithSpeakers.LoadAsync(db, recording, CancellationToken.None));
        if (segments.Count == 0)
        {
            throw new BadRequestException("no_answer", "recordingId");
        }

        var cleanup = request.Task == CLEANUP;
        var task = cleanup ? LlmTask.Cleanup : LlmTask.Summary;
        var route = new TaskRoute(task, model, null);
        var run = new LlmRun(Guid.NewGuid(), recording.Id, task, LlmCallKind.Test, UserId);
        var capture = new UsageCapturingCompletion(completion);
        var started = clock.GetTimestamp();
        var sections = cleanup
            ? await CleanAsync(capture, segments, route, run, recording.UserId)
            : await SummariseAsync(capture, segments, recording, route, run);
        var took = clock.GetElapsedTime(started);
        if (sections.Count == 0)
        {
            throw new BadRequestException("no_answer", "model");
        }

        return new ModelTestView(
            string.Create(CultureInfo.InvariantCulture, $"Answered in {took.TotalSeconds:0.0} s"),
            UsageLabel(capture, model),
            sections,
            Note(request.Task, model));
    }

    private Guid UserId => currentUser.Id ?? throw new InvalidOperationException("Test is always reached by a signed-in person.");

    // The first part of the transcript, up to a few thousand characters: enough to judge a model, cheap to run.
    private static List<TranscriptSegment> Piece(IReadOnlyList<TranscriptSegment> all)
    {
        var kept = new List<TranscriptSegment>();
        var size = 0;
        foreach (var segment in all)
        {
            if (size >= SAMPLE_CHARACTERS)
            {
                break;
            }
            kept.Add(segment);
            size += segment.Text.Length;
        }
        return kept;
    }

    private async Task<IReadOnlyList<ModelTestSectionView>> SummariseAsync(
        UsageCapturingCompletion capture, List<TranscriptSegment> segments, Recordings.Data.Recording recording, TaskRoute route, LlmRun run)
    {
        var template = await templates.GetGeneralAsync(CancellationToken.None);
        var last = segments[^1];
        var input = new TranscriptInput(recording.Title, recording.Language, last.EndMs, segments);
        ISummaryEngine engine = new SummaryEngine(capture);
        EngineResult result;
        try
        {
            result = await engine.SummariseAsync(template, input, route, run, [], new Progress<PartProgress>(), CancellationToken.None);
        }
        catch (LlmFailureException failure) when (failure.Failure.Kind is LlmFailureKind.TimedOut or LlmFailureKind.BadResponse)
        {
            throw new BadRequestException("no_answer", "model");
        }

        var parsed = SummaryMarkdownParser.Parse(result.Markdown);
        var sections = new List<ModelTestSectionView>();
        if (!string.IsNullOrWhiteSpace(parsed.Overview))
        {
            sections.Add(new ModelTestSectionView("Overview", parsed.Overview));
        }
        sections.AddRange(parsed.Sections
            .Where(s => s.Items.Count > 0)
            .Select(s => new ModelTestSectionView(s.Heading, string.Join(" ", s.Items.Select(i => i.Owner == null ? i.Text : $"{i.Owner}: {i.Text}")))));
        return sections;
    }

    private async Task<IReadOnlyList<ModelTestSectionView>> CleanAsync(
        UsageCapturingCompletion capture, List<TranscriptSegment> segments, TaskRoute route, LlmRun run, Guid ownerId)
    {
        var raw = segments.Select(s => new RawSegment(s.Index, s.StartMs, s.EndMs, s.Text)).ToList();
        ICleanupEngine engine = new CleanupEngine(capture);
        CleanupOutput output;
        try
        {
            output = await engine.CleanAsync(new CleanupInput(raw, CleanupMode.Light, await vocabulary.ForUserAsync(ownerId, CancellationToken.None), route, run), new Progress<CleanupProgress>(), CancellationToken.None);
        }
        catch (LlmFailureException failure) when (failure.Failure.Kind is LlmFailureKind.TimedOut or LlmFailureKind.BadResponse)
        {
            throw new BadRequestException("no_answer", "model");
        }

        var text = new StringBuilder();
        foreach (var segment in output.Segments.Where(s => !s.KeptRaw && !string.IsNullOrWhiteSpace(s.Text)))
        {
            text.Append(text.Length == 0 ? "" : " ").Append(segment.Text.Trim());
        }
        return text.Length == 0 ? [] : [new ModelTestSectionView("Clean-up", text.ToString())];
    }

    // "2,914 in · 286 out · $0.0043": the cost the provider reported, else the tokens at the model's price, free for a local model.
    private static string UsageLabel(UsageCapturingCompletion capture, RoutedModel model)
    {
        var tokens = TokenLabels.InOut(capture.InputTokens, capture.OutputTokens);
        var cost = capture.ReportedCostUsd
            ?? (model.Where == ModelWhere.Local ? 0m : Priced(capture, model.Prices));
        return cost is { } usd ? $"{tokens} · {MoneyLabels.Exact(usd)}" : $"{tokens} · no price";
    }

    private static decimal? Priced(UsageCapturingCompletion capture, ModelPrices? prices)
        => prices == null ? null : (capture.InputTokens * prices.InputPerMillion + capture.OutputTokens * prices.OutputPerMillion) / 1_000_000m;

    private static string Note(string task, RoutedModel model)
    {
        var (input, output) = PerHourEstimate.Tokens(task);
        var name = task == CLEANUP ? "clean-up" : "a summary";
        var label = PerHourEstimate.Label(task, model.Prices?.InputPerMillion, model.Prices?.OutputPerMillion, model.Where == ModelWhere.Local);
        return string.Create(CultureInfo.InvariantCulture, $"≈ per hour: one recorded hour is about {input:N0} tokens in and {output:N0} out for {name}. At this model's price that is {label}.");
    }
}
