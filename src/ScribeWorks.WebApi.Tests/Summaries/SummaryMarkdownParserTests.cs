using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Summaries;

// Pure helper, so these are plain unit tests.
public class SummaryMarkdownParserTests
{
    [Test]
    public void Parse_WhenGolden_ShouldReturnOverviewSectionsTimesAndOwners()
    {
        var parsed = SummaryMarkdownParser.Parse(Golden.LoadText("summaries/summary.md"));

        parsed.Overview.ShouldStartWith("The team agreed to ship the Android beta");
        parsed.Sections.Select(s => s.Heading).ShouldBe(["Key points", "Decisions", "Action items"]);
        var point = parsed.Sections[0].Items[0];
        point.Text.ShouldBe("The Android build is ready apart from the import bug.");
        point.AtMs.ShouldBe(252_000);
        point.AtLabel.ShouldBe("04:12");
        point.Owner.ShouldBeNull();
        var actions = parsed.Sections[2].Items;
        actions[0].Owner.ShouldBe("Marco");
        actions[0].NoOwnerSaid.ShouldBeFalse();
        actions[0].Text.ShouldBe("Fix the duplicate-import bug and add a test with a renamed file, by Thursday.");
        actions[1].Owner.ShouldBeNull();
        actions[1].NoOwnerSaid.ShouldBeTrue();
        actions[1].AtLabel.ShouldBe("24:05");
    }

    [Test]
    public void Parse_WhenHandEditedWithoutTimes_ShouldKeepBullets()
    {
        var parsed = SummaryMarkdownParser.Parse("## Overview\nShort.\n\n## Decisions\n- Ship it\n* Keep **bold** text\n- **Priya:** Call Apple\n");

        parsed.Overview.ShouldBe("Short.");
        var items = parsed.Sections.ShouldHaveSingleItem().Items;
        items.Select(i => i.Text).ShouldBe(["Ship it", "Keep **bold** text", "Call Apple"]);
        items.ShouldAllBe(i => i.AtMs == null && i.AtLabel == null);
        items[2].Owner.ShouldBe("Priya");
    }

    [Test]
    public void Parse_WhenNoHeadings_ShouldReturnOneParagraph()
    {
        var parsed = SummaryMarkdownParser.Parse("Just a few words\nover two lines.");

        parsed.Overview.ShouldBe("Just a few words over two lines.");
        parsed.Sections.ShouldBeEmpty();
    }

    [Test]
    public void Parse_WhenBlankOrNull_ShouldReturnNothing()
    {
        foreach (var text in new string?[] { null, "", "  \n\n " })
        {
            var parsed = SummaryMarkdownParser.Parse(text);
            parsed.Overview.ShouldBeNull();
            parsed.Sections.ShouldBeEmpty();
        }
    }

    [Test]
    public void Parse_WhenHourTimeAndParagraphSection_ShouldLabelHoursAndKeepParagraphAsItem()
    {
        var parsed = SummaryMarkdownParser.Parse("## Summary\nOne.\n## Notes\nA note typed as text.\n- Late point [1:02:03]\n");

        var notes = parsed.Sections.ShouldHaveSingleItem();
        notes.Heading.ShouldBe("Notes");
        notes.Items[0].Text.ShouldBe("A note typed as text.");
        notes.Items[0].AtMs.ShouldBeNull();
        notes.Items[1].AtMs.ShouldBe(3_723_000);
        notes.Items[1].AtLabel.ShouldBe("1:02:03");
    }

    [Test]
    public void Parse_WhenFirstSectionHasBullets_ShouldKeepItAsASectionWithNoOverview()
    {
        var parsed = SummaryMarkdownParser.Parse("## To-dos\n- Buy milk [00:10]\n");

        parsed.Overview.ShouldBeNull();
        parsed.Sections.ShouldHaveSingleItem().Heading.ShouldBe("To-dos");
    }
}
