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

        line.ShouldBe("2026-12-06T09:15:42Z\t1\tabc123\tLena Fischer\t\tPixel 9\t\t");
        ConsentRecordLine.Parse(line).ShouldBe(row);
    }

    [Test]
    public void Format_WithATabInTheName_ShouldWriteASpace()
    {
        var row = new ConsentRecordRow(At, "1", "abc123", "Lena\tFischer\r\nJr", null, "web", null);

        var line = ConsentRecordLine.Format(row);

        line.Split('\t').Length.ShouldBe(8);
        line.ShouldContain("\tLena Fischer Jr\t");
        line.ShouldNotContain("\n");
    }

    [Test]
    public void FormatThenParse_WithPlaces_ShouldGiveTheSameFields()
    {
        var row = new ConsentRecordRow(At, "shared-1", "def456", "Lena Fischer", "en-GB", "web", null, "EU and EEA; Texas");

        var line = ConsentRecordLine.Format(row);

        line.Split('\t').Length.ShouldBe(8);
        line.ShouldEndWith("\tEU and EEA; Texas");
        ConsentRecordLine.Parse(line).ShouldBe(row);
    }

    [Test]
    public void Parse_WithSevenFields_ShouldReadNoPlaces()
    {
        var row = ConsentRecordLine.Parse("2026-12-06T09:15:42Z\t1\tabc123\tLena Fischer\ten-GB\tweb\thttps://scribe.example.com/retention-policy");

        row.LivesOutside.ShouldBeNull();
        row.PolicyUrl.ShouldBe("https://scribe.example.com/retention-policy");
    }

    [Test]
    public void Parse_WithSixOrNineFields_ShouldThrow()
    {
        Should.Throw<FormatException>(() => ConsentRecordLine.Parse("a\tb\tc\td\te\tf"));
        Should.Throw<FormatException>(() => ConsentRecordLine.Parse("a\tb\tc\td\te\tf\tg\th\ti"));
    }
}
