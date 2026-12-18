using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Tags;

namespace ScribeWorks.WebApi.Tests.Summaries.Engine;

[TestFixture]
public class SuggestedTagsParserTests
{
    private const string Body = "## Overview\nAll good.\n";

    private static readonly TagOption Acme = new(Guid.NewGuid(), "Acme rollout", "d");
    private static readonly TagOption OneToOne = new(Guid.NewGuid(), "1:1", "d");
    private static readonly TagOption Board = new(Guid.NewGuid(), "Board", "d");
    private static readonly TagOption Inc = new(Guid.NewGuid(), "Acme Inc.", "d");
    private static readonly TagOption Eu = new(Guid.NewGuid(), "Hiring (EU)", "d");
    private static readonly List<TagOption> Offered = [Acme, OneToOne, Board, .. Enumerable.Range(1, 6).Select(i => new TagOption(Guid.NewGuid(), "T" + i, "d"))];

    [Test]
    public void Extract_WhenNamesAreExact_ShouldGiveTheirIdsAndTakeTheLineOut()
    {
        var (markdown, ids) = SuggestedTagsParser.Extract("Tags: Acme rollout, Board\n" + Body, Offered);

        ids.ShouldBe([Acme.Id, Board.Id]);
        markdown.ShouldNotContain("Tags");
        markdown.Trim().ShouldBe(Body.Trim());
    }

    [Test]
    public void Extract_WhenOtherCaseQuotedOrBold_ShouldStillMatch()
    {
        var (_, ids) = SuggestedTagsParser.Extract("**Tags:** \"acme ROLLOUT\", **Board**, `1:1`.\n" + Body, Offered);

        ids.ShouldBe([Acme.Id, Board.Id, OneToOne.Id]);
    }

    [TestCase("## Tags: Board")]
    [TestCase("**Tags**: Board")]
    [TestCase("tags: Board")]
    public void Extract_WhenLineIsDressed_ShouldStillTakeItOut(string line)
    {
        var (markdown, ids) = SuggestedTagsParser.Extract(line + "\n" + Body, Offered);

        ids.ShouldBe([Board.Id]);
        markdown.Trim().ShouldBe(Body.Trim());
    }

    [Test]
    public void Extract_WhenNameIsMadeUp_ShouldDropIt()
    {
        var (_, ids) = SuggestedTagsParser.Extract("Tags: Nonsense, Board\n" + Body, Offered);

        ids.ShouldBe([Board.Id]);
    }

    [Test]
    public void Extract_WhenMoreThanFive_ShouldKeepTheFirstFive()
    {
        var names = string.Join(", ", Offered.Select(o => o.Name));

        var (_, ids) = SuggestedTagsParser.Extract("Tags: " + names + "\n" + Body, Offered);

        ids.ShouldBe(Offered.Take(5).Select(o => o.Id).ToList());
    }

    [Test]
    public void Extract_WhenNamesRepeat_ShouldCountOnce()
    {
        var (_, ids) = SuggestedTagsParser.Extract("Tags: Board, board, Board\n" + Body, Offered);

        ids.ShouldBe([Board.Id]);
    }

    [Test]
    public void Extract_WhenOfferedNameEndsInAFullStopOrBracket_ShouldMatchItCopiedExactly()
    {
        var offered = new List<TagOption>(Offered) { Inc, Eu };

        var (_, ids) = SuggestedTagsParser.Extract("Tags: Acme Inc., Hiring (EU)\n" + Body, offered);

        ids.ShouldBe([Inc.Id, Eu.Id]);
    }

    [Test]
    public void Extract_WhenTwoOfferedNamesCleanTheSame_ShouldPreferTheExactCopy()
    {
        var plain = new TagOption(Guid.NewGuid(), "Acme", "d");
        var dotted = new TagOption(Guid.NewGuid(), "Acme.", "d");

        SuggestedTagsParser.Extract("Tags: Acme.\n" + Body, [plain, dotted]).TagIds.ShouldBe([dotted.Id]);
        SuggestedTagsParser.Extract("Tags: Acme\n" + Body, [dotted, plain]).TagIds.ShouldBe([plain.Id]);
    }

    [Test]
    public void Extract_WhenNameHasAColon_ShouldMatchIt()
    {
        var (_, ids) = SuggestedTagsParser.Extract("Tags: 1:1\n" + Body, Offered);

        ids.ShouldBe([OneToOne.Id]);
    }

    [TestCase("Tags: none")]
    [TestCase("Tags: None.")]
    [TestCase("Tags: NONE")]
    [TestCase("Tags:")]
    [TestCase("Tags: Nonsense, Other")]
    public void Extract_WhenNoneFitOrAllUnknown_ShouldGiveAnEmptyList(string line)
    {
        var (markdown, ids) = SuggestedTagsParser.Extract(line + "\n" + Body, Offered);

        ids.ShouldNotBeNull();
        ids.ShouldBeEmpty();
        markdown.Trim().ShouldBe(Body.Trim());
    }

    [Test]
    public void Extract_WhenNoLine_ShouldGiveNullAndTheSameMarkdown()
    {
        var (markdown, ids) = SuggestedTagsParser.Extract(Body, Offered);

        ids.ShouldBeNull();
        markdown.ShouldBe(Body);
    }

    [Test]
    public void Extract_WhenTitleComesFirst_ShouldFindTheLineSecond()
    {
        var (markdown, ids) = SuggestedTagsParser.Extract("Title: Weekly\n\nTags: Board\n" + Body, Offered);

        ids.ShouldBe([Board.Id]);
        markdown.ShouldContain("Title: Weekly");
        markdown.ShouldNotContain("Tags");
    }

    [Test]
    public void Extract_WhenTagsComeBeforeTheTitle_ShouldLeaveTheTitleFirst()
    {
        var (markdown, ids) = SuggestedTagsParser.Extract("Tags: Board\nTitle: Weekly\n" + Body, Offered);

        ids.ShouldBe([Board.Id]);
        SuggestedTitleParser.Extract(markdown).Title.ShouldBe("Weekly");
    }

    [Test]
    public void Extract_WhenATagsHeadingIsASectionOfTheTemplate_ShouldLeaveItAlone()
    {
        var text = "## Tags\nBoard, Acme rollout\n" + Body;

        var (markdown, ids) = SuggestedTagsParser.Extract(text, Offered);

        ids.ShouldBeNull();
        markdown.ShouldBe(text);
    }

    [Test]
    public void Extract_WhenTagsAppearLaterInTheSummary_ShouldLeaveThemAlone()
    {
        var text = Body + "## Key points\n- A\n- B\nTags: Board\n";

        var (markdown, ids) = SuggestedTagsParser.Extract(text, Offered);

        ids.ShouldBeNull();
        markdown.ShouldBe(text);
    }
}
