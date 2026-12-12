using ScribeWorks.WebApi.Features.Cleanup.Engine;
using Shouldly;

namespace ScribeWorks.WebApi.Tests.Cleanup.RealModel;

// Opt-in: skipped unless the real-model variables are set (see CleanupRealModelFixture). These assert only what does not depend
// on the model's output, plus the Measure's target in Light. They print the vocabulary rate and the kept-raw count for every mode.
public class CleanupRealModelTests : CleanupRealModelFixture
{
    public static IEnumerable<TestCaseData> EveryModeOnEveryTranscript()
        => from transcript in CleanupTestSet.All
           from mode in Enum.GetValues<CleanupMode>()
           select new TestCaseData(transcript, mode).SetArgDisplayNames(transcript.Title, mode.ToString());

    [TestCaseSource(nameof(EveryModeOnEveryTranscript))]
    public async Task Clean_WhenAnyMode_ShouldReturnOneSegmentPerRawSegment(CleanupTestTranscript transcript, CleanupMode mode)
    {
        var cleaned = await CleanAsync(transcript, mode);

        AssertShape(cleaned);
        cleaned.Output.Segments.Count.ShouldBe(cleaned.Raw.Count);
    }

    [Test]
    public async Task Clean_WhenAllTranscriptsAreLight_ShouldSpellAtLeast95PercentOfVocabularyRight()
    {
        var overall = await OverallAsync(CleanupMode.Light);

        var missed = string.Join(", ", overall.Terms.Where(t => t.Right < t.Expected).Select(t => $"{t.Term} {t.Right}/{t.Expected}"));
        overall.Expected.ShouldBeGreaterThan(0);
        overall.Rate.ShouldBeGreaterThanOrEqualTo(TARGET_RATE, $"Light vocabulary rate {overall.Rate:P1} ({overall.Right}/{overall.Expected}); missed: {missed}");
    }

    [TestCase(CleanupMode.Verbatim)]
    [TestCase(CleanupMode.Polished)]
    public async Task Clean_WhenAllTranscriptsAreInOtherModes_ShouldReportTheOverallVocabularyRate(CleanupMode mode)
    {
        var overall = await OverallAsync(mode);

        await TestContext.Out.WriteLineAsync($"OVERALL {mode} vocabulary rate {overall.Rate:P1} ({overall.Right}/{overall.Expected}); the target of {TARGET_RATE:P0} is asserted for Light only");
        overall.Expected.ShouldBeGreaterThan(0);
    }

    // SCR-4's Measure, answered in Q1: 95% of vocabulary occurrences spelt right in Light.
    private const double TARGET_RATE = 0.95;

    private async Task<MeasureResult> OverallAsync(CleanupMode mode)
    {
        var results = new List<MeasureResult>();
        foreach (var transcript in CleanupTestSet.All)
        {
            results.Add((await CleanAsync(transcript, mode)).Measure);
        }

        return MeasureResult.Combine(results);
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
