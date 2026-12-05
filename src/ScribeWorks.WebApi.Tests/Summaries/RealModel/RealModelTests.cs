using System.Text.RegularExpressions;
using ScribeWorks.WebApi.Features.Summaries;

namespace ScribeWorks.WebApi.Tests.Summaries.RealModel;

// Opt-in: runs only with SCRIBEWORKS_TEST_REAL_LLM_URL set (see RealModelFixture). Each test is one transcript through the
// real pipeline, with Detect on, and checks the choice, the times and the language.
[TestFixture]
public partial class RealModelTests : RealModelFixture
{
    [Test]
    public async Task VoiceNote_WhenSummarised_ShouldDetectVoiceNoteWithTimesInsideTheRecording()
    {
        var outcome = await SummariseAsync(VoiceNoteTranscript.English);

        AssertGood(outcome, VoiceNoteTranscript.English);
        outcome.Card.Template!.Name.ShouldBe(VoiceNoteTranscript.English.ExpectedTemplate);
    }

    [Test]
    public async Task ThaiVoiceNote_WhenSummarised_ShouldBeWrittenInThai()
    {
        var outcome = await SummariseAsync(VoiceNoteTranscript.Thai);

        AssertGood(outcome, VoiceNoteTranscript.Thai);
        outcome.Card.Template!.Name.ShouldBe(VoiceNoteTranscript.Thai.ExpectedTemplate);
        ThaiLetters().Matches(outcome.Card.Markdown!).Count.ShouldBeGreaterThan(40);
    }

    [Test]
    public async Task Meeting_WhenSummarised_ShouldDetectMeetingWithTimesInsideTheRecording()
    {
        var outcome = await SummariseAsync(MeetingTranscript.Meeting);

        AssertGood(outcome, MeetingTranscript.Meeting);
        outcome.Card.Template!.Name.ShouldBe(MeetingTranscript.Meeting.ExpectedTemplate);
    }

    [Test]
    public async Task Lecture_WhenLong_ShouldSplitIntoPartsAndCombine()
    {
        var outcome = await SummariseAsync(LectureTranscript.Lecture);

        AssertGood(outcome, LectureTranscript.Lecture);
        outcome.Card.Template!.Name.ShouldBe(LectureTranscript.Lecture.ExpectedTemplate);

        // The lecture is about 12,500 tokens: three parts at the default window of 8,192, one part once a part may hold it all
        // (60% of the window, so from about a 21,000-token window). Only a small window must split.
        var window = int.TryParse(Environment.GetEnvironmentVariable("SCRIBEWORKS_TEST_REAL_LLM_CONTEXT"), out var tokens) ? tokens : 8192;
        if (window <= 16384)
        {
            outcome.Parts.ShouldBeGreaterThan(1);
        }
    }

    private static void AssertGood(Outcome outcome, RealTranscript transcript)
    {
        var card = outcome.Card;
        card.State.ShouldBe(SummaryStates.Ready, card.Error);
        card.NotSure.ShouldBeNull();
        var markdown = card.Markdown!;
        var times = TimesIn(markdown);
        times.ShouldNotBeEmpty();
        times.ShouldAllBe(t => t * 1000 <= transcript.DurationMs);
        Bullets(markdown).ShouldAllBe(b => times.Count > 0 && Regex.IsMatch(b, @"\[\d{1,2}(:\d{2}){1,2}\]"));
    }

    [GeneratedRegex(@"[฀-๿]")]
    private static partial Regex ThaiLetters();
}
