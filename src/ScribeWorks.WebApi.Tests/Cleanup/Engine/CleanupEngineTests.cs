using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Vocabulary;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.Engine;

namespace ScribeWorks.WebApi.Tests.Cleanup.Engine;

// The engine has no HTTP surface, so these construct it with a scripted model, as SummaryEngineTests do.
[TestFixture]
public class CleanupEngineTests
{
    private sealed class Progress : IProgress<CleanupProgress>
    {
        private readonly List<CleanupProgress> reports = [];

        public IReadOnlyList<CleanupProgress> Reports => reports;

        public void Report(CleanupProgress value) => reports.Add(value);
    }

    private static readonly RawSegment[] Raw =
    [
        new(0, 0, 1000, "um so we ship on friday"),
        new(1, 1000, 2000, "the budget is twelve thousand dollars"),
        new(2, 2000, 3000, "doctor nguyen will review it"),
    ];

    // A window of 1 token makes every segment its own part.
    private static TaskRoute Route(int context = 8192) => TestRoutes.To(new LlmEndpoint("https://example.com/v1", null, "model", context), LlmTask.Cleanup);

    private static CleanupInput Input(IReadOnlyList<RawSegment>? segments = null, MergedVocabulary? vocabulary = null, int context = 8192, CleanupMode mode = CleanupMode.Light)
        => new(segments ?? Raw, mode, vocabulary ?? MergedVocabulary.Empty, Route(context), TestRoutes.Run(LlmTask.Cleanup));

    private static Task<CleanupOutput> Run(IRoutedCompletion client, CleanupInput input, Progress? progress = null)
        => new CleanupEngine(client).CleanAsync(input, progress ?? new Progress(), CancellationToken.None);

    private static string UserText(IReadOnlyList<LlmMessage> messages) => messages.Single(m => m.Role == LlmRole.User).Content;

    [Test]
    public async Task CleanupEngine_WhenModelReturnsEveryLine_ShouldKeepOneCleanSegmentPerRawSegment()
    {
        var model = new ScriptedLlmClient((_, _) => "¶ [0] We ship on Friday.\n[1] The budget is twelve thousand dollars.\n¶ [2] Doctor Nguyen will review it.");

        var output = await Run(model, Input());

        output.Segments.Select(s => s.Index).ShouldBe([0, 1, 2]);
        output.Segments.Select(s => s.Text).ShouldBe(["We ship on Friday.", "The budget is twelve thousand dollars.", "Doctor Nguyen will review it."]);
        output.Segments.Select(s => s.ParagraphStart).ShouldBe([true, false, true]);
        output.KeptRawCount.ShouldBe(0);
        output.FailedParts.ShouldBeEmpty();
        output.RemovedWords.ShouldBeGreaterThan(0);
        model.Calls.Count.ShouldBe(1);
    }

    [Test]
    public async Task CleanupEngine_WhenModelDropsALine_ShouldKeepThatSegmentRaw()
    {
        var model = new ScriptedLlmClient((_, _) => "[0] We ship on Friday.\n[2] Doctor Nguyen will review it.");

        var output = await Run(model, Input());

        output.Segments[1].KeptRaw.ShouldBeTrue();
        output.Segments[1].Text.ShouldBe("the budget is twelve thousand dollars");
        output.KeptRawCount.ShouldBe(1);
        output.FailedParts.ShouldBeEmpty();
    }

    [Test]
    public async Task CleanupEngine_WhenModelRewritesMeaning_ShouldKeepThatSegmentRawAndCountIt()
    {
        var model = new ScriptedLlmClient((_, _) => "[0] We ship on Friday.\n[1] Lunch will be served at noon in the garden.\n[2] Doctor Nguyen will review it.");

        var output = await Run(model, Input());

        output.Segments[1].KeptRaw.ShouldBeTrue();
        output.Segments[1].Text.ShouldBe("the budget is twelve thousand dollars");
        output.KeptRawCount.ShouldBe(1);
    }

    [Test]
    public async Task CleanupEngine_WhenSecondPartFails_ShouldKeepFirstPartAndReportTheFailedRange()
    {
        var model = new ScriptedLlmClient((messages, _) => UserText(messages).StartsWith("[1]")
            ? throw new LlmFailureException(new LlmFailure(LlmFailureKind.TimedOut, "No answer."))
            : UserText(messages).Replace("um so we", "We"));
        var progress = new Progress();

        var output = await Run(model, Input(context: 1), progress);

        output.FailedParts.Select(p => (p.PartIndex, p.FromIndex, p.ToIndex)).ShouldBe([(1, 1, 1)]);
        output.FailureKind.ShouldBe(LlmFailureKind.TimedOut);
        output.Segments[0].KeptRaw.ShouldBeFalse();
        output.Segments[1].KeptRaw.ShouldBeTrue();
        output.Segments[2].KeptRaw.ShouldBeFalse();
        output.KeptRawCount.ShouldBe(0);
        progress.Reports[^1].ShouldBe(new CleanupProgress(3, 3));
        model.Calls.Count.ShouldBe(1 + 3 + 1);
    }

    [Test]
    public async Task CleanupEngine_WhenAPartFailsTwiceThenSucceeds_ShouldKeepIt()
    {
        var model = new ScriptedLlmClient((messages, call) => call < 3
            ? throw new LlmFailureException(new LlmFailure(LlmFailureKind.ServerError, "Server error."))
            : "[0] We ship on Friday.\n[1] The budget is twelve thousand dollars.\n[2] Doctor Nguyen will review it.");

        var output = await Run(model, Input());

        output.FailedParts.ShouldBeEmpty();
        output.FailureKind.ShouldBeNull();
        output.Segments[0].Text.ShouldBe("We ship on Friday.");
        model.Calls.Count.ShouldBe(3);
    }

    [Test]
    public async Task CleanupEngine_WhenGivenARange_ShouldReturnOnlyThoseRawIndexes()
    {
        var model = new ScriptedLlmClient((messages, _) => UserText(messages));

        var output = await Run(model, Input(segments: [Raw[1], Raw[2]]));

        output.Segments.Select(s => s.Index).ShouldBe([1, 2]);
        UserText(model.Calls[0]).ShouldNotContain("[0]");
    }

    [Test]
    public async Task CleanupEngine_WhenReplyIsEmpty_ShouldFailThatPartNotThrow()
    {
        var model = new ScriptedLlmClient((_, _) => "   ");

        var output = await Run(model, Input());

        output.FailedParts.ShouldHaveSingleItem().ShouldBe(new ScribeWorks.WebApi.Features.Cleanup.Data.FailedPart(0, 0, 2));
        output.FailureKind.ShouldBe(LlmFailureKind.BadResponse);
        output.Segments.ShouldAllBe(s => s.KeptRaw);
        model.Calls.Count.ShouldBe(3);
    }

    [Test]
    public async Task CleanupEngine_WhenModelMissesAHeardAsForm_ShouldStillWriteTheWriteAsForm()
    {
        var term = new MergedTerm(Guid.NewGuid(), "Dr. Nguyen", ["doctor nguyen"], "mine", false, null);
        var vocabulary = new MergedVocabulary([term], VocabularyResolver.StampOf([term]));
        var model = new ScriptedLlmClient((_, _) => "[2] Doctor Nguyen will review it.");

        var output = await Run(model, Input(segments: [Raw[2]], vocabulary: vocabulary));

        output.Segments.Single().Text.ShouldBe("Dr. Nguyen will review it.");
        output.VocabularyFixes.ShouldBe(1);
        output.Segments.Single().Fixes.Single().WriteAs.ShouldBe("Dr. Nguyen");
        model.Calls[0][0].Content.ShouldContain("doctor nguyen -> Dr. Nguyen");
    }

    [Test]
    public async Task CleanupEngine_WhenModelReplacesAListedTerm_ShouldKeepThatSegmentRaw()
    {
        var term = new MergedTerm(Guid.NewGuid(), "Grafana", ["graph on a"], "mine", false, null);
        var vocabulary = new MergedVocabulary([term], VocabularyResolver.StampOf([term]));
        var raw = new RawSegment(0, 0, 1000, "we moved the graph on a dashboards to the new host");
        var model = new ScriptedLlmClient((_, _) => "[0] We moved the Loki dashboards to the new host.");

        var output = await Run(model, Input(segments: [raw], vocabulary: vocabulary));

        output.KeptRawCount.ShouldBe(1);
        output.Segments.Single().Text.ShouldBe("we moved the Grafana dashboards to the new host");
    }
}
