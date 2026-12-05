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
}
