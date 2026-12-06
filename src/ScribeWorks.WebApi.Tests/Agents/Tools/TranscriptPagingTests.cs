using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Agents.Tools;

// The pure arithmetic behind get_transcript.
public class TranscriptPagingTests
{
    [TestCase("90", 90_000)]
    [TestCase("0", 0)]
    [TestCase("90.5", 90_500)]
    [TestCase("1:30", 90_000)]
    [TestCase("15:00", 900_000)]
    [TestCase("1:02:05", 3_725_000)]
    [TestCase(" 12:34 ", 754_000)]
    public void TranscriptPaging_ParseTime_ShouldReadSecondsAndClocks(string text, long expectedMs)
    {
        TranscriptPaging.ParseTime("from", text).ShouldBe(expectedMs);
    }

    [TestCase("")]
    [TestCase("soon")]
    [TestCase("1:75")]
    [TestCase("1:61:00")]
    [TestCase("-5")]
    [TestCase("1:2:3:4")]
    [TestCase("99999999999")]
    [TestCase("999999999")]
    [TestCase("100:00:01")]
    [TestCase("6001:00")]
    public void TranscriptPaging_ParseTime_ShouldNameTheArgumentWhenItIsNotATime(string text)
    {
        Should.Throw<BadRequestException>(() => TranscriptPaging.ParseTime("from", text)).Message.ShouldStartWith("from must be");
    }

    [Test]
    public void TranscriptPaging_WindowOf_ShouldSpanFifteenMinutes()
    {
        var window = TranscriptPaging.WindowOf(600_000, null);

        window.StartMs.ShouldBe(600_000);
        window.EndMs.ShouldBe(1_500_000);
        window.ReachesPageEnd.ShouldBeTrue();
    }

    [Test]
    public void TranscriptPagingWindowOf_WhenToIsSooner_ShouldStopThere()
    {
        var window = TranscriptPaging.WindowOf(0, 60_000);

        window.EndMs.ShouldBe(60_000);
        window.ReachesPageEnd.ShouldBeFalse();
    }

    [Test]
    public void TranscriptPagingWindowOf_WhenToIsLater_ShouldStillStopAtFifteenMinutes()
    {
        TranscriptPaging.WindowOf(0, 3_600_000).EndMs.ShouldBe(900_000);
    }

    [Test]
    public void TranscriptPagingWindowOf_WhenToIsNotAfterFrom_ShouldNameTheArgument()
    {
        Should.Throw<BadRequestException>(() => TranscriptPaging.WindowOf(60_000, 60_000)).Message.ShouldBe("to must be after from.");
    }

    [Test]
    public void TranscriptPaging_NextCursor_ShouldBeThePageEndOnlyWhenThereIsMore()
    {
        var full = TranscriptPaging.WindowOf(0, null);
        var cut = TranscriptPaging.WindowOf(0, 60_000);

        TranscriptPaging.NextCursor(full, anythingAfter: true).ShouldBe("900000");
        TranscriptPaging.NextCursor(full, anythingAfter: false).ShouldBeNull();
        TranscriptPaging.NextCursor(cut, anythingAfter: true).ShouldBeNull();
    }

    [Test]
    public void TranscriptPaging_ParseTime_ShouldAcceptExactlyHundredHours()
    {
        TranscriptPaging.ParseTime("to", "100:00:00").ShouldBe(TranscriptPaging.MAX_MS);
    }

    [TestCase("360000001")]
    [TestCase("9999999999999999999999")]
    public void TranscriptPaging_ParseCursor_ShouldRefuseOutOfRange(string cursor)
    {
        Should.Throw<BadRequestException>(() => TranscriptPaging.ParseCursor(cursor)).Message.ShouldStartWith("cursor ");
    }

    [Test]
    public void TranscriptPaging_ParseCursor_ShouldRoundTripAndRefuseAnythingElse()
    {
        TranscriptPaging.ParseCursor("900000").ShouldBe(900_000);
        Should.Throw<BadRequestException>(() => TranscriptPaging.ParseCursor("abc")).Message.ShouldStartWith("cursor ");
    }

    [TestCase(0, 1)]
    [TestCase(1, 1)]
    [TestCase(900_000, 1)]
    [TestCase(900_001, 2)]
    [TestCase(7_200_000, 8)]
    public void TranscriptPaging_PageCount_ShouldCountFifteenMinutePages(long durationMs, int pages)
    {
        TranscriptPaging.PageCount(durationMs).ShouldBe(pages);
    }

    [TestCase(0, "0:00")]
    [TestCase(4_900, "0:04")]
    [TestCase(754_000, "12:34")]
    [TestCase(3_599_999, "59:59")]
    [TestCase(3_725_000, "1:02:05")]
    public void TranscriptPaging_Label_ShouldBeWholeSeconds(long ms, string label)
    {
        TranscriptPaging.Label(ms).ShouldBe(label);
    }
}
