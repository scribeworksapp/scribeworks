using ScribeWorks.WebApi.Features.Corrections.Export;

namespace ScribeWorks.WebApi.Tests.Corrections.Export;

[TestFixture]
public class ExportLabelsTests
{
    private const long MINUTE = 60_000;

    [Test]
    public void Summary_WhenTheSampleFigures_ShouldReadLikeTheContract()
    {
        ExportLabels.Summary(187, 19 * MINUTE, 4).ShouldBe("187 corrected lines · 19 min of audio · 4 people");
    }

    [Test]
    public void Summary_WhenOneLineAndOnePerson_ShouldUseSingulars()
    {
        ExportLabels.Summary(1, MINUTE, 1).ShouldBe("1 corrected line · 1 min of audio · 1 person");
    }

    [Test]
    public void Summary_WhenNothing_ShouldReadZeros()
    {
        ExportLabels.Summary(0, 0, 0).ShouldBe("0 corrected lines · 0 min of audio · 0 people");
    }

    [TestCase(1L, "1 min")]
    [TestCase(20_000L, "1 min")]
    [TestCase(29_999L, "1 min")]
    public void Summary_WhenUnderAMinute_ShouldShowOneMinute(long audioMs, string audio)
    {
        ExportLabels.Summary(2, audioMs, 1).ShouldContain($" · {audio} of audio · ");
    }

    [TestCase(90_000L, "2 min")]
    [TestCase(89_999L, "1 min")]
    [TestCase(150_000L, "3 min")]
    public void Summary_WhenHalfAMinute_ShouldRoundAwayFromZero(long audioMs, string audio)
    {
        ExportLabels.Summary(2, audioMs, 1).ShouldContain($" · {audio} of audio · ");
    }

    [TestCase(59 * MINUTE, "59 min")]
    [TestCase(60 * MINUTE, "1 h")]
    [TestCase(65 * MINUTE, "1 h 5 min")]
    [TestCase((59 * MINUTE) + 40_000, "1 h")]
    [TestCase(125 * MINUTE, "2 h 5 min")]
    public void Summary_WhenAnHourOrMore_ShouldReadHoursAndMinutes(long audioMs, string audio)
    {
        ExportLabels.Summary(9, audioMs, 3).ShouldContain($" · {audio} of audio · ");
    }

    [Test]
    public void ViewOf_WhenTwoRecordingsOfOnePerson_ShouldCountLinesAudioAndPeople()
    {
        var selection = FakeCorrectionsExport.TwoLines();

        var view = ExportLabels.ViewOf(selection);

        view.Lines.ShouldBe(2);
        view.SummaryLabel.ShouldBe("2 corrected lines · 1 min of audio · 1 person");
    }
}
