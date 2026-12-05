using ScribeWorks.WebApi.Features.Summaries.Engine;

namespace ScribeWorks.WebApi.Tests.Summaries.Engine;

[TestFixture]
public class SummaryMarkdownNormaliserTests
{
    private static readonly TemplateSection[] Sections = [new("Overview", ""), new("Key points", "")];

    [Test]
    public void Normalise_WhenTimePastDuration_ShouldDropTime()
    {
        var result = SummaryMarkdownNormaliser.Normalise("## Overview\nHi\n## Key points\n- Late point [10:00]\n- Fine point [01:30]\n", Sections, 120_000);

        result.ShouldContain("- Late point\n");
        result.ShouldContain("- Fine point [01:30]");
    }

    [Test]
    public void Normalise_WhenUnknownHeading_ShouldDropSection()
    {
        var result = SummaryMarkdownNormaliser.Normalise("## Overview\nHi\n## Jokes\n- Not wanted [00:10]\n## key points\n- Kept\n", Sections, 120_000);

        result.ShouldNotContain("Jokes");
        result.ShouldNotContain("Not wanted");
        result.ShouldContain("## Key points\n- Kept");
    }

    [Test]
    public void Normalise_WhenBulletHasNoTime_ShouldKeepIt()
    {
        SummaryMarkdownNormaliser.Normalise("## Key points\n- No time here\n", Sections, 1000).ShouldContain("- No time here");
    }

    [Test]
    public void Normalise_WhenPreambleBeforeFirstHeading_ShouldPutItUnderFirstSection()
    {
        SummaryMarkdownNormaliser.Normalise("Just a paragraph.\n## Key points\n- a [00:01]\n", Sections, 5000)
            .ShouldStartWith("## Overview\nJust a paragraph.");
    }

    [Test]
    public void Normalise_WhenLineIsOnlyATime_ShouldDropIt()
    {
        var result = SummaryMarkdownNormaliser.Normalise("## Key points\n[06:35]\n- [07:40]\n- Real point [08:45]\n[09:00].\n", Sections, 3_600_000);

        result.ShouldBe("## Key points\n- Real point [08:45]\n");
    }

    [Test]
    public void Normalise_WhenTimeIsGarbled_ShouldRemoveTheTokenAndKeepTheBullet()
    {
        // Real: the 4,096 lecture wrote "[051:20] [29:00]" and "[18:00, 21:35, 24:00]".
        var result = SummaryMarkdownNormaliser.Normalise(
            "## Key points\n- Isolation levels [051:20] [29:00]\n- Anomalies [18:00, 21:35, 24:00]\n- Odd [12:75]\n- Kept [1:17:00]\n", Sections, 4_830_000);

        result.ShouldContain("- Isolation levels [29:00]\n");
        result.ShouldContain("- Anomalies\n");
        result.ShouldContain("- Odd\n");
        result.ShouldContain("- Kept [1:17:00]");
    }

    [Test]
    public void Normalise_WhenBracketIsNotATime_ShouldKeepIt()
    {
        SummaryMarkdownNormaliser.Normalise("## Key points\n- See [note 3: caveats] and [x]\n", Sections, 1000).ShouldContain("- See [note 3: caveats] and [x]");
    }
}
