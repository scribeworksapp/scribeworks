using System.Text.RegularExpressions;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.Engine;

namespace ScribeWorks.WebApi.Tests.Ai.Fallback;

// The clean-up companion of SplitTests: a fallback with a smaller window sets the size of every part.
[TestFixture]
public class CleanupSplitTests
{
    [Test]
    public async Task CleanupEngine_ShouldSplitByTheSmallerContextOfPrimaryAndFallback()
    {
        var raw = Enumerable.Range(0, 80).Select(i => new RawSegment(i, i * 1000, (i + 1) * 1000, $"segment number {i} with some words to fill the window")).ToList();
        var big = new LlmEndpoint("https://big.example.test/v1", null, "big", 8192);
        var small = new LlmEndpoint("https://small.example.test/v1", null, "small", 2048);
        var promptTokens = Features.Summaries.Engine.TokenEstimate.TokensOf(CleanupPrompt.System(CleanupMode.Light, Features.Vocabulary.MergedVocabulary.Empty).Length);
        var expectedParts = CleanupParts.Split(raw, CleanupParts.BudgetTokens(2048, promptTokens)).Count;
        var primaryOnlyParts = CleanupParts.Split(raw, CleanupParts.BudgetTokens(8192, promptTokens)).Count;
        var model = new ScriptedLlmClient((messages, _) => string.Join('\n', messages.Single(m => m.Role == LlmRole.User).Content.Split('\n').Where(l => Regex.IsMatch(l, @"^\[\d+\]"))));
        var input = new CleanupInput(raw, CleanupMode.Light, Features.Vocabulary.MergedVocabulary.Empty, TestRoutes.To(big, LlmTask.Cleanup, small), TestRoutes.Run(LlmTask.Cleanup));

        var output = await new CleanupEngine(model).CleanAsync(input, new Progress<CleanupProgress>(), CancellationToken.None);

        expectedParts.ShouldBeGreaterThan(primaryOnlyParts);
        model.Calls.Count.ShouldBe(expectedParts);
        output.FailedParts.ShouldBeEmpty();
    }
}
