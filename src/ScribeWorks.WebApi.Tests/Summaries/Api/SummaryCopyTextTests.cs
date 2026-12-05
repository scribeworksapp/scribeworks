using ScribeWorks.WebApi.Features.Summaries;

namespace ScribeWorks.WebApi.Tests.Summaries.Api;

[TestFixture]
public class SummaryCopyTextTests
{
    private const string STORED = "## Overview\nShip it.\n## Action items\n- **Marco:** Fix it. [11:20]\n- **No owner said:** Write the email. [1:04:05]\n- Plain bullet.\n";

    [Test]
    public void Markdown_WhenParsedGolden_ShouldUseParenthesisedTimesAndLink()
    {
        var text = SummaryCopyText.Markdown("Weekly", "Wed 3 Dec 2026, 10:00 · 31:55 · Meeting summary", "Overview", SummaryMarkdownParser.Parse(STORED), "https://scribe.example.com/recordings/1");

        text.ShouldBe(
            "# Weekly\nWed 3 Dec 2026, 10:00 · 31:55 · Meeting summary\n\n## Overview\nShip it.\n\n## Action items\n- **Marco:** Fix it. (11:20)\n- **No owner said:** Write the email. (1:04:05)\n- Plain bullet.\n\nLink: https://scribe.example.com/recordings/1\n");
    }

    [Test]
    public void Markdown_WhenNoLink_ShouldEndWithTheLastBullet()
    {
        var text = SummaryCopyText.Markdown("Weekly", "line", null, SummaryMarkdownParser.Parse(STORED), null);

        text.ShouldEndWith("- Plain bullet.\n");
        text.ShouldContain("## Overview");
    }

    [Test]
    public void Plain_WhenMarkdown_ShouldDropHeadingMarksAndBold()
    {
        var plain = SummaryCopyText.Plain("# Weekly\nline\n\n## Action items\n- **Marco:** Fix it. (11:20)\n");

        plain.ShouldBe("Weekly\nline\n\nAction items\n- Marco: Fix it. (11:20)\n");
    }

    [Test]
    public void FirstHeading_WhenStoredText_ShouldNameTheOverviewSection()
    {
        SummaryCopyText.FirstHeading("## Summary\nHello.\n## To-dos\n- x").ShouldBe("Summary");
        SummaryCopyText.FirstHeading("Just text.").ShouldBeNull();
    }
}
