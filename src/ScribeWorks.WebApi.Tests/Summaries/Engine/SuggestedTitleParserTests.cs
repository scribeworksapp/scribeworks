using ScribeWorks.WebApi.Features.Summaries.Engine;

namespace ScribeWorks.WebApi.Tests.Summaries.Engine;

[TestFixture]
public class SuggestedTitleParserTests
{
    private const string Body = "## Overview\nAll good.\n";

    [Test]
    public void Extract_WhenQuotedTitleWithFullStop_ShouldCleanItAndLeaveItOutOfTheMarkdown()
    {
        var (markdown, title) = SuggestedTitleParser.Extract("Title: \"Weekly planning.\"\n\n" + Body);

        title.ShouldBe("Weekly planning");
        markdown.ShouldNotContain("Title:");
        markdown.Trim().ShouldBe(Body.Trim());
    }

    [TestCase("**Title**: Weekly planning")]
    [TestCase("**Title:** Weekly planning")]
    [TestCase("# Title: Weekly planning")]
    public void Extract_WhenTitleLineIsBoldOrAHeading_ShouldStillTakeItOut(string line)
    {
        var (markdown, title) = SuggestedTitleParser.Extract(line + "\n\n" + Body);

        title.ShouldBe("Weekly planning");
        markdown.ShouldNotContain("Title");
        markdown.Trim().ShouldBe(Body.Trim());
    }

    [Test]
    public void Extract_WhenNoTitleLine_ShouldReturnNullAndTheMarkdownUnchanged()
    {
        var (markdown, title) = SuggestedTitleParser.Extract(Body);

        title.ShouldBeNull();
        markdown.ShouldBe(Body);
    }

    [Test]
    public void Extract_WhenTitleLineIsEmpty_ShouldReturnNullButStillDropTheLine()
    {
        var (markdown, title) = SuggestedTitleParser.Extract("Title:   \n" + Body);

        title.ShouldBeNull();
        markdown.ShouldNotContain("Title:");
    }

    [Test]
    public void Extract_WhenTitleIsLongerThan80_ShouldCutAtAWordBoundary()
    {
        var long120 = string.Join(' ', Enumerable.Repeat("planning", 15));

        var (_, title) = SuggestedTitleParser.Extract($"Title: {long120}\n" + Body);

        title!.Length.ShouldBeLessThanOrEqualTo(80);
        title.ShouldBe(string.Join(' ', Enumerable.Repeat("planning", 9)));
    }

    [Test]
    public void Extract_WhenTitleLineComesAfterAHeading_ShouldLeaveItAlone()
    {
        var text = Body + "Title: something the summary says\n";

        var (markdown, title) = SuggestedTitleParser.Extract(text);

        title.ShouldBeNull();
        markdown.ShouldBe(text);
    }
}
