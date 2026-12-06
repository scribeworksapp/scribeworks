using ScribeWorks.WebApi.Features.Cleanup.Engine;

namespace ScribeWorks.WebApi.Tests.Cleanup.Engine;

[TestFixture]
public class CleanupPartsTests
{
    private static List<RawSegment> Segments(int count, int length)
        => [.. Enumerable.Range(10, count).Select(i => new RawSegment(i, i * 1000L, (i + 1) * 1000L, new string('x', length)))];

    [Test]
    public void CleanupParts_WhenEverythingFits_ShouldMakeOnePart()
    {
        var parts = CleanupParts.Split(Segments(5, 100), 1000);

        var part = parts.ShouldHaveSingleItem();
        (part.FromIndex, part.ToIndex).ShouldBe((10, 14));
    }

    [Test]
    public void CleanupParts_WhenItDoesNotFit_ShouldSplitBetweenSegmentsInOrder()
    {
        var parts = CleanupParts.Split(Segments(6, 100), 60);

        parts.Count.ShouldBeGreaterThan(1);
        parts.SelectMany(p => p.Segments).Select(s => s.Index).ShouldBe([10, 11, 12, 13, 14, 15]);
        parts.Select(p => p.PartIndex).ShouldBe(Enumerable.Range(0, parts.Count));
    }

    [Test]
    public void CleanupParts_WhenOneSegmentIsLargerThanTheBudget_ShouldStillKeepItWhole()
    {
        var parts = CleanupParts.Split(Segments(2, 4000), 10);

        parts.Select(p => p.Segments.Count).ShouldBe([1, 1]);
    }
}
