using ScribeWorks.WebApi.Features.Summaries.Engine;

namespace ScribeWorks.WebApi.Tests.Summaries.Engine;

[TestFixture]
public class TranscriptSplitterTests
{
    [Test]
    public void Split_WhenTwoHourTranscriptAt8k_ShouldMakePartsUnderBudgetAtSegmentBoundaries()
    {
        var transcript = EngineFixtures.Transcript(120);
        var budget = TokenEstimate.PartBudgetTokens(8192);

        var parts = TranscriptSplitter.Split(transcript.Segments, budget);

        parts.Count.ShouldBeGreaterThan(1);
        parts.ShouldAllBe(p => TokenEstimate.TokensOf(p.Text.Length) <= budget);
        parts[0].FirstSegmentIndex.ShouldBe(0);
        parts[^1].LastSegmentIndex.ShouldBe(119);
        for (var i = 1; i < parts.Count; i++)
        {
            // One segment of overlap, and no segment is lost or cut.
            parts[i].FirstSegmentIndex.ShouldBe(parts[i - 1].LastSegmentIndex);
        }

        parts.SelectMany(p => p.Text.Split('\n', StringSplitOptions.RemoveEmptyEntries)).Distinct().Count().ShouldBe(120);
    }

    [Test]
    public void Split_WhenFitsOnePart_ShouldNotCombine()
    {
        var parts = TranscriptSplitter.Split(EngineFixtures.Transcript(5).Segments, TokenEstimate.PartBudgetTokens(8192));

        parts.Count.ShouldBe(1);
    }

    [Test]
    public void Split_WhenOneSegmentOverBudget_ShouldKeepItAlone()
    {
        TranscriptSegment[] segments = [new(0, 0, 1000, new string('y', 4000)), new(1, 1000, 2000, "short")];

        var parts = TranscriptSplitter.Split(segments, 100);

        parts.Count.ShouldBe(2);
        parts[1].FirstSegmentIndex.ShouldBe(1);
    }
}
