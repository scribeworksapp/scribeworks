using System.Text.RegularExpressions;

namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// D22: the model's reply may open with a "Title: ..." line before the first heading. It is taken out of the Markdown and
// cleaned: trimmed, quotes and a closing full stop dropped, cut at MAX_LENGTH on a word boundary. No line, or an empty
// one, means no suggestion.
public static partial class SuggestedTitleParser
{
    public const int MAX_LENGTH = 80;

    public static (string Markdown, string? Title) Extract(string markdown)
    {
        var lines = markdown.Replace("\r", "").Split('\n').ToList();
        for (var i = 0; i < lines.Count; i++)
        {
            var line = lines[i].Trim();
            if (line.Length == 0)
            {
                continue;
            }

            if (TitlePattern().Match(line) is not { Success: true } match)
            {
                break;
            }

            lines.RemoveAt(i);
            return (string.Join('\n', lines), Clean(match.Groups[1].Value));
        }

        return (markdown, null);
    }

    private static string? Clean(string raw)
    {
        var title = raw.Trim().Trim('"', '\'', '\u201c', '\u201d', '\u2018', '\u2019', '*').Trim().TrimEnd('.').Trim();
        if (title.Length > MAX_LENGTH)
        {
            var cut = title.LastIndexOf(' ', MAX_LENGTH);
            title = (cut > 0 ? title[..cut] : title[..MAX_LENGTH]).TrimEnd(' ', ',', ';', ':', '-', '.');
        }

        return title.Length == 0 ? null : title;
    }

    [GeneratedRegex(@"^(?:#{1,6}\s*)?(?:\*\*)?Title(?::\*\*|\*\*:|:)\s*(.*)$", RegexOptions.IgnoreCase)]
    private static partial Regex TitlePattern();
}
