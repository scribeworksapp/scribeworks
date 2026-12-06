using ScribeWorks.WebApi.Features.Cleanup.Engine;
using Shouldly;

namespace ScribeWorks.WebApi.Tests.Cleanup.RealModel;

// Opt-in: skipped unless the real-model variables are set (see CleanupRealModelFixture). These assert only what does not depend
// on tuning. They print the vocabulary rate and the kept-raw count; the Measure's target is asserted after tuning.
public class CleanupRealModelTests : CleanupRealModelFixture
{
    public static IEnumerable<TestCaseData> Transcripts()
        => CleanupTestSet.All.Select(t => new TestCaseData(t).SetArgDisplayNames(t.Title));

    [TestCaseSource(nameof(Transcripts))]
    public async Task Clean_WhenLight_ShouldReturnOneSegmentPerRawSegment(CleanupTestTranscript transcript)
    {
        var cleaned = await CleanAsync(transcript, CleanupMode.Light);

        AssertShape(cleaned);
        cleaned.Output.Segments.Count.ShouldBe(cleaned.Raw.Count);
    }

    [TestCase(CleanupMode.Verbatim)]
    [TestCase(CleanupMode.Polished)]
    public async Task Clean_WhenMeetingInOtherModes_ShouldReturnOneSegmentPerRawSegment(CleanupMode mode)
    {
        var cleaned = await CleanAsync(CleanupTestSet.Meeting, mode);

        AssertShape(cleaned);
        cleaned.Output.Segments.Count.ShouldBe(cleaned.Raw.Count);
    }

    [Test]
    public async Task Clean_WhenAllTranscriptsAreLight_ShouldReportTheOverallVocabularyRate()
    {
        var results = new List<MeasureResult>();
        foreach (var transcript in CleanupTestSet.All)
        {
            results.Add((await CleanAsync(transcript, CleanupMode.Light)).Measure);
        }

        var overall = MeasureResult.Combine(results);
        await TestContext.Out.WriteLineAsync($"OVERALL Light vocabulary rate {overall.Rate:P1} ({overall.Right}/{overall.Expected}); target 95%, asserted after tuning");
        overall.Expected.ShouldBeGreaterThan(0);
    }

    // One clean segment per raw segment, in order; every failed part reported as a valid range whose segments were kept raw.
    private static void AssertShape(Cleaned cleaned)
    {
        var output = cleaned.Output;
        output.Segments.Select(s => s.Index).ShouldBe(cleaned.Raw.Select(r => r.Index));
        output.KeptRawCount.ShouldBe(output.Segments.Count(s => s.KeptRaw));
        foreach (var part in output.FailedParts)
        {
            part.FromIndex.ShouldBeInRange(0, cleaned.Raw.Count - 1);
            part.ToIndex.ShouldBeInRange(part.FromIndex, cleaned.Raw.Count - 1);
            output.Segments.Where(s => s.Index >= part.FromIndex && s.Index <= part.ToIndex).ShouldAllBe(s => s.KeptRaw);
        }

        if (output.FailedParts.Count > 0)
        {
            output.FailureKind.ShouldNotBeNull();
        }
    }
}
