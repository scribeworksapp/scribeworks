using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Tests.Summaries.RealModel;

namespace ScribeWorks.WebApi.Tests.Summaries.Engine;

// The gaps the real-model check found in the time fallback (SCR-421): a bullet that names the wrong person, and a Thai summary
// written as plain lines instead of bullets.
[TestFixture]
public class TimeMatcherSpeechTests
{
    private static TranscriptSegment[] Segments(RealTranscript transcript)
        => transcript.Segments.Select((s, i) => new TranscriptSegment(i, s.StartMs, s.EndMs, s.Text)).ToArray();

    [Test]
    public void FillMissing_WhenBulletNamesTheWrongPerson_ShouldStillMatchOnTheOtherWords()
    {
        // Real: the 32,768 meeting stayed untimed because the model named Dana; Tom wrote the email draft (at 2:25, stretched x4).
        var result = TimeMatcher.FillMissing(
            "## Key points\n- Dana will write the announcement email copy by the 9th, Marco will provide final screenshots by the next day.\n",
            Segments(MeetingTranscript.Meeting));

        result.ShouldContain("by the next day. [08:12]");
    }

    [Test]
    public void FillMissing_WhenOwnerPrefixNamesTheWrongPerson_ShouldMatchOnTheText()
    {
        var result = TimeMatcher.FillMissing(
            "## Action items\n- **Dana:** write the draft of the announcement email copy for marketing\n", Segments(MeetingTranscript.Meeting));

        result.ShouldMatch(@"marketing \[\d\d:\d\d\]\n");
    }

    // Real output: Thai at 32,768 had a Summary section of plain lines, no bullets and no To-dos, so nothing could be timed.
    [Test]
    public void FillMissing_WhenThaiSummaryIsPlainLines_ShouldTimeEachPointLineAndNotTheFirst()
    {
        var markdown = string.Join('\n',
            "## Summary",
            "ผู้เขียนบันทึกข้อมูลไว้ก่อนที่ลืม ตอนนี้ผู้เขียนเพิ่งออกจากห้องถนนฮาร์เบอร์ ต้องการเก็บข้อมูลไว้ก่อนที่จะลืม",
            "ผู้เขียนแนะนำเรื่องแรกคือกร๊อกน้ำในครัวยังหยดอยู่ ต้องติดต่อช่างประปาในวันพฤหัสบดี ไม่ใช่วันศุกร์เพราะผู้เช่าจะย้ายเข้าวันศุกร์",
            "ต้องวัดห้องให้ดีๆ ผู้เขียนคิดว่าห้องน่าจะกว้างประมาณสามเมตรคูณสามเมตรครึ่ง แต่ก็แค่เดา",
            "อีกอย่างคืออย่าลืมส่งเลขมิเตอร์ให้ปริยา ไฟฟ้าสี่หมื่นหนึ่งพันกว่าๆ จดไว้หลังใบเสร็จ อยู่ในกระเป๋าเสื้อแจ็กเก็ต",
            "");

        var result = TimeMatcher.FillMissing(markdown, Segments(VoiceNoteTranscript.Thai));

        var lines = result.Split('\n');
        lines[1].ShouldNotContain("[");
        lines[2].ShouldEndWith("[00:11]");
        lines[3].ShouldEndWith("[01:12]");
        lines[4].ShouldEndWith("[01:47]");
        lines[2].ShouldStartWith("- ");
    }
}
