using System.Text;
using System.Text.RegularExpressions;
using ScribeWorks.WebApi.Features.Summaries.Contracts;

namespace ScribeWorks.WebApi.Features.Summaries;

// The "copy" format (W6) and its plain-text form, as pure text. Times are "(mm:ss)" here, not "[mm:ss]" as in the stored Markdown.
public static partial class SummaryCopyText
{
    private const string DEFAULT_OVERVIEW_HEADING = "Overview";

    // title, date line, the overview and each section, and a link when there is one.
    public static string Markdown(string title, string dateLine, string? overviewHeading, ParsedSummary summary, string? link)
    {
        var text = new StringBuilder();
        text.Append("# ").Append(title).Append('\n').Append(dateLine).Append('\n');
        if (summary.Overview != null)
        {
            text.Append("\n## ").Append(overviewHeading ?? DEFAULT_OVERVIEW_HEADING).Append('\n').Append(summary.Overview).Append('\n');
        }
        foreach (var section in summary.Sections)
        {
            text.Append("\n## ").Append(section.Heading).Append('\n');
            foreach (var item in section.Items)
            {
                text.Append("- ").Append(Owner(item)).Append(item.Text).Append(item.AtLabel == null ? "" : $" ({item.AtLabel})").Append('\n');
            }
        }
        if (link != null)
        {
            text.Append("\nLink: ").Append(link).Append('\n');
        }
        return text.ToString();
    }

    // The same text without Markdown marks: no # on headings and no ** around owners.
    public static string Plain(string copyText) => Bold().Replace(Heading().Replace(copyText, ""), "$1");

    // The first "## Heading" of a stored summary, which names the overview section ("Overview", "Summary").
    public static string? FirstHeading(string markdown)
        => FirstHeadingPattern().Match(markdown) is { Success: true } match ? match.Groups[1].Value.Trim() : null;

    private static string Owner(SummaryItemView item)
    {
        if (item.Owner != null)
        {
            return $"**{item.Owner}:** ";
        }
        return item.NoOwnerSaid ? "**No owner said:** " : "";
    }

    [GeneratedRegex(@"^#{1,6} ", RegexOptions.Multiline)]
    private static partial Regex Heading();

    [GeneratedRegex(@"\*\*(.+?)\*\*")]
    private static partial Regex Bold();

    [GeneratedRegex(@"^##\s+(.+?)\s*$", RegexOptions.Multiline)]
    private static partial Regex FirstHeadingPattern();
}
