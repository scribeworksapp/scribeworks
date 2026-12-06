using ScribeWorks.WebApi.Features.Summaries.Engine;

namespace ScribeWorks.WebApi.Tests.Summaries.Engine;

[TestFixture]
public class DetectSampleTests
{
    private static TranscriptInput Minutes(int minutes) => EngineFixtures.Transcript(minutes);

    [Test]
    public void Sample_When2Hours_ShouldStopAt10Minutes()
    {
        var sample = DetectSample.Take(Minutes(120));

        sample.ToMs.ShouldBe(10 * 60_000);
        sample.Segments.Count.ShouldBe(10);
        sample.Label.ShouldBe("00:00–10:00 (first 10 min)");
    }

    [Test]
    public void Sample_When5Minutes_ShouldReadAll()
    {
        var sample = DetectSample.Take(Minutes(5));

        sample.Segments.Count.ShouldBe(5);
        sample.ToMs.ShouldBe(5 * 60_000);
        sample.Label.ShouldBe("00:00–05:00 (whole recording)");
    }

    [Test]
    public void Sample_When20Minutes_ShouldRead3Minutes()
    {
        var sample = DetectSample.Take(Minutes(20));

        sample.ToMs.ShouldBe(3 * 60_000);
        sample.Label.ShouldBe("00:00–03:00 (first 3 min)");
    }

    [Test]
    public void Sample_When32Minutes_ShouldReadFirstTenPercentOnASegmentEnd()
    {
        // 10% of 31:55 is 3:11.5; the last segment that ends inside it ends at 3:00.
        var segments = Enumerable.Range(0, 32).Select(i => new TranscriptSegment(i, i * 60_000L, (i + 1) * 60_000L, "x")).ToList();
        var sample = DetectSample.Take(new TranscriptInput("t", "en", 31 * 60_000L + 55_000, segments));

        sample.ToMs.ShouldBe(3 * 60_000);
        sample.Label.ShouldBe("00:00–03:00 (first 10%)");
    }

    [Test]
    public void Sample_ShouldEndOnSegmentBoundary()
    {
        var segments = Enumerable.Range(0, 60).Select(i => new TranscriptSegment(i, i * 25_000L, (i + 1) * 25_000L, "x")).ToList();
        var sample = DetectSample.Take(new TranscriptInput("t", "en", 25 * 60_000L, segments));

        // 25 min: 10% is 2.5 min, raised to 3 min = 180 s; segments end every 25 s, so the cut is at 175 s.
        sample.ToMs.ShouldBe(175_000);
        sample.Segments[^1].EndMs.ShouldBe(sample.ToMs);
        segments.Select(s => s.EndMs).ShouldContain(sample.ToMs);
    }

    [Test]
    public void Sample_WhenFirstSegmentIsLongerThanTheSample_ShouldKeepIt()
    {
        var sample = DetectSample.Take(new TranscriptInput("t", "en", 30 * 60_000L, [new(0, 0, 20 * 60_000L, "x"), new(1, 20 * 60_000L, 30 * 60_000L, "y")]));

        sample.Segments.Count.ShouldBe(1);
    }
}
