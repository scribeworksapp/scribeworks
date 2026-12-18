using System.Text.RegularExpressions;
using ScribeWorks.WebApi.Features.Tags;

namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// SCR-1605 C5: when tags were offered, the reply carries a "Tags: a, b" line among its first two non-blank lines. It is taken
// out of the Markdown like the title. Names match the offered ones ignoring case after trimming quotes, asterisks, backticks,
// brackets and a closing full stop; unknown names are dropped, repeats count once and the first MAX_TAGS are kept. "none", or
// only unknown names, is an empty list. No line is null: the model made no choice.
public static partial class SuggestedTagsParser
{
    public const int MAX_TAGS = 5;

    private const int LINES_LOOKED_AT = 2;

    public static (string Markdown, IReadOnlyList<Guid>? TagIds) Extract(string markdown, IReadOnlyList<TagOption> offered)
    {
        var lines = markdown.Replace("\r", "").Split('\n').ToList();
        var seen = 0;
        for (var i = 0; i < lines.Count && seen < LINES_LOOKED_AT; i++)
        {
            var line = lines[i].Trim();
            if (line.Length == 0)
            {
                continue;
            }

            seen++;
            if (TagsPattern().Match(line) is { Success: true } match)
            {
                lines.RemoveAt(i);
                return (string.Join('\n', lines), Choose(match.Groups[1].Value, offered));
            }
        }

        return (markdown, null);
    }

    private static List<Guid> Choose(string raw, IReadOnlyList<TagOption> offered)
    {
        var chosen = new List<Guid>();
        foreach (var piece in raw.Split(',', '，', '、'))
        {
            var name = Clean(piece);
            if (name.Length == 0 || name.Equals("none", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            // An exact copy wins over a name that only cleans to the same text ("Acme" and "Acme.").
            var trimmed = piece.Trim();
            var tag = offered.FirstOrDefault(o => o.Name.Equals(trimmed, StringComparison.OrdinalIgnoreCase))
                ?? offered.FirstOrDefault(o => Clean(o.Name).Equals(name, StringComparison.OrdinalIgnoreCase));
            if (tag != null && !chosen.Contains(tag.Id) && chosen.Count < MAX_TAGS)
            {
                chosen.Add(tag.Id);
            }
        }

        return chosen;
    }

    // The same cleaning for the model's pieces and the offered names, so a name that ends in a full stop or a bracket still
    // matches when it is copied exactly.
    private static string Clean(string raw)
        => raw.Trim().TrimEnd('.').Trim('"', '\'', '\u201c', '\u201d', '\u2018', '\u2019', '*', '`', '[', ']', '(', ')').Trim().TrimEnd('.').Trim();

    [GeneratedRegex(@"^(?:#{1,6}\s*)?(?:\*\*)?Tags(?::\*\*|\*\*:|:)\s*(.*)$", RegexOptions.IgnoreCase)]
    private static partial Regex TagsPattern();
}
