using ScribeWorks.WebApi.Features.VoiceProfiles;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Contracts;

public class ConsentRecordLineTests
{
    private static readonly DateTimeOffset At = new(2026, 12, 6, 9, 15, 42, TimeSpan.Zero);

    [Test]
    public void Format_ThenParse_ShouldGiveTheSameFields()
    {
        var row = new ConsentRecordRow(At, "1", "abc123", "Lena Fischer", "en-GB", "web", "https://scribe.example.com/retention-policy");

        ConsentRecordLine.Parse(ConsentRecordLine.Format(row)).ShouldBe(row);
    }

    [Test]
    public void Format_WithNullLocaleAndPolicyUrl_ShouldLeaveThoseFieldsEmpty()
    {
        var row = new ConsentRecordRow(At, "1", "abc123", "Lena Fischer", null, "Pixel 9", null);

        var line = ConsentRecordLine.Format(row);

        line.ShouldBe("2026-12-06T09:15:42Z\t1\tabc123\tLena Fischer\t\tPixel 9\t");
        ConsentRecordLine.Parse(line).ShouldBe(row);
    }

    [Test]
    public void Format_WithATabInTheName_ShouldWriteASpace()
    {
        var row = new ConsentRecordRow(At, "1", "abc123", "Lena\tFischer\r\nJr", null, "web", null);

        var line = ConsentRecordLine.Format(row);

        line.Split('\t').Length.ShouldBe(7);
        line.ShouldContain("\tLena Fischer Jr\t");
        line.ShouldNotContain("\n");
    }
}
