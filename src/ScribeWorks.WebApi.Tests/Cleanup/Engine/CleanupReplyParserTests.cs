using ScribeWorks.WebApi.Features.Cleanup.Engine;

namespace ScribeWorks.WebApi.Tests.Cleanup.Engine;

[TestFixture]
public class CleanupReplyParserTests
{
    private static readonly HashSet<int> Valid = [0, 1, 2, 3];

    [Test]
    public void CleanupReplyParser_WhenReplyHasParagraphMarks_ShouldSetParagraphStart()
    {
        var lines = CleanupReplyParser.Parse("¶ [0] First.\n[1] Second.\n¶[2] Third.", Valid);

        lines.Keys.Order().ShouldBe([0, 1, 2]);
        lines[0].ShouldBe(new CleanupReplyParser.Line("First.", true));
        lines[1].ParagraphStart.ShouldBeFalse();
        lines[2].ShouldBe(new CleanupReplyParser.Line("Third.", true));
    }

    [Test]
    public void CleanupReplyParser_WhenNumberIsOutOfRangeOrRepeated_ShouldIgnoreThoseLines()
    {
        var lines = CleanupReplyParser.Parse("[0] A.\n[9] Out of range.\n[1] B.\n[1] B again.\nSome chatter.\n[2]\n[x] Nope.", Valid);

        lines.Keys.ShouldBe([0]);
    }

    [TestCase(null)]
    [TestCase("")]
    [TestCase("\n\n")]
    public void CleanupReplyParser_WhenReplyIsMissingOrBlank_ShouldReturnNothing(string? reply)
    {
        CleanupReplyParser.Parse(reply, Valid).ShouldBeEmpty();
    }
}
