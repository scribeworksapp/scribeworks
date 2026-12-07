using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.Engine;

namespace ScribeWorks.WebApi.Tests.Ai.Routing;

[TestFixture]
public class SplitTests
{
    [Test]
    public async Task Engine_ShouldSplitByTheSmallerContextOfPrimaryAndFallback()
    {
        var transcript = EngineFixtures.Transcript(120);
        var big = new LlmEndpoint("https://big.example.test/v1", null, "big", 8192);
        var small = new LlmEndpoint("https://small.example.test/v1", null, "small", 2048);
        var expectedParts = TranscriptSplitter.Split(transcript.Segments, TokenEstimate.PartBudgetTokens(2048)).Count;
        var primaryOnlyParts = TranscriptSplitter.Split(transcript.Segments, TokenEstimate.PartBudgetTokens(8192)).Count;
        var client = new ScriptedLlmClient((_, _) => "## Key points\n- A point [00:10]\n");

        var result = await new SummaryEngine(client).SummariseAsync(
            EngineFixtures.Meeting, transcript, TestRoutes.To(big, fallback: small), TestRoutes.Run(), [], new EngineFixtures.Recorder(), CancellationToken.None);

        expectedParts.ShouldBeGreaterThan(primaryOnlyParts);
        result.Parts.ShouldBe(expectedParts);
    }
}
