using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Tests.Summaries.RealModel;

namespace ScribeWorks.WebApi.Tests.Summaries.Engine;

[TestFixture]
public class TimeMatcherTests
{
    private static readonly TranscriptSegment[] English =
    [
        new(0, 0, 10_000, "First thing, the kitchen tap is still dripping so ring the plumber tomorrow morning."),
        new(1, 71_000, 80_000, "Measure the back room properly, it is about three metres by three and a half."),
        new(2, 107_000, 115_000, "Send Priya the meter readings, the electricity was written on a receipt."),
    ];

    [Test]
    public void FillMissing_WhenBulletMatchesSegment_ShouldGiveItsStartTime()
    {
        var result = TimeMatcher.FillMissing("## Key points\n- Call the plumber about the dripping tap\n- Measuring the back room\n", English);

        result.ShouldContain("- Call the plumber about the dripping tap [00:00]");
        result.ShouldContain("- Measuring the back room [01:11]");
    }

    [Test]
    public void FillMissing_WhenBulletIsUnrelated_ShouldLeaveItUntimed()
    {
        var result = TimeMatcher.FillMissing("## Key points\n- Budget approved for the new marketing campaign\n", English);

        result.ShouldBe("## Key points\n- Budget approved for the new marketing campaign\n");
    }

    [Test]
    public void FillMissing_WhenBulletHasTime_ShouldKeepIt()
    {
        var result = TimeMatcher.FillMissing("## Key points\n- Measure the back room [09:09]\n", English);

        result.ShouldBe("## Key points\n- Measure the back room [09:09]\n");
    }

    [Test]
    public void FillMissing_WhenTimeIsFollowedByAFullStop_ShouldKeepItAndAddNone()
    {
        var result = TimeMatcher.FillMissing("## Key points\n- Measure the back room [09:09].\n", English);

        result.ShouldBe("## Key points\n- Measure the back room [09:09].\n");
    }

    [Test]
    public void FillMissing_WhenOverviewParagraph_ShouldNotAddTime()
    {
        var result = TimeMatcher.FillMissing("## Overview\nThe speaker measures the back room properly.\n", English);

        result.ShouldBe("## Overview\nThe speaker measures the back room properly.\n");
    }

    [Test]
    public void FillMissing_WhenOwnerBullet_ShouldMatchOnTheTextNotTheOwner()
    {
        var result = TimeMatcher.FillMissing("## Action items\n- **Priya:** send the meter readings\n", English);

        result.ShouldContain("send the meter readings [01:47]");
    }

    [Test]
    public void FillMissing_WhenThaiTranscript_ShouldMatchOnCharacterNgrams()
    {
        TranscriptSegment[] thai =
        [
            new(0, 0, 9_000, "วันนี้ต้องโทรหาช่างประปาให้มาซ่อมก๊อกน้ำที่ห้องครัว"),
            new(1, 72_000, 80_000, "ต้องวัดห้องด้านหลังให้ละเอียดก่อนทำเป็นห้องทำงาน"),
        ];

        var result = TimeMatcher.FillMissing("## To-dos\n- โทรหาช่างประปา\n- วัดห้องด้านหลัง\n- ซื้อสีทาทางเดิน\n", thai);

        result.ShouldContain("- โทรหาช่างประปา [00:00]");
        result.ShouldContain("- วัดห้องด้านหลัง [01:12]");
        result.ShouldContain("- ซื้อสีทาทางเดิน\n");
    }

    // Real output of the 8,192 lecture combine (SCR-413): write skew at [04:35], where the lecture is still on begin and commit.
    [Test]
    public void FillMissing_WhenModelTimeSegmentSharesNoMeaningfulWords_ShouldReplaceItWithBestMatch()
    {
        var result = TimeMatcher.FillMissing(
            "## Main ideas\n- Write skew happens when two transactions read the same facts and write different rows, violating a business rule. [04:35]\n",
            Lecture());

        result.ShouldNotContain("[04:35]");
        result.ShouldContain("violating a business rule. [26:20]");
    }

    [Test]
    public void FillMissing_WhenModelTimeIsOffAndTheWordsAreRare_ShouldPickTheSegmentWithTheRareWords()
    {
        // Real: "Deadlock ... [20:20]" and "Two-phase locking ... [19:05]" from the 8,192 combine; the lecture covers them at 33-34 min.
        var result = TimeMatcher.FillMissing(
            "## Terms\n- Deadlock: A cycle of transactions waiting for each other, often caused by locks held on the same resource. [20:20]\n"
            + "- Two-phase locking: A strict discipline that holds all locks until the transaction commits or aborts. [19:05]\n",
            Lecture());

        result.ShouldContain("same resource. [33:30]");
        result.ShouldContain("commits or aborts. [32:20]");
    }

    [Test]
    public void FillMissing_WhenNothingMatchesWell_ShouldLeaveTheModelTime()
    {
        var result = TimeMatcher.FillMissing("## Key points\n- Budget approved for the new marketing campaign [04:35]\n", Lecture());

        result.ShouldBe("## Key points\n- Budget approved for the new marketing campaign [04:35]\n");
    }

    [Test]
    public void FillMissing_WhenModelTimeSegmentMatches_ShouldKeepIt()
    {
        var result = TimeMatcher.FillMissing("## Key points\n- The plumber about the dripping tap [00:00]\n", English);

        result.ShouldBe("## Key points\n- The plumber about the dripping tap [00:00]\n");
    }

    private static TranscriptSegment[] Lecture()
        => LectureTranscript.Lecture.Segments.Select((s, i) => new TranscriptSegment(i, s.StartMs, s.EndMs, s.Text)).ToArray();
}
