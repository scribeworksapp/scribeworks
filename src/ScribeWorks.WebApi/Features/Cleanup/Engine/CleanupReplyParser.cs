using System.Text.RegularExpressions;

namespace ScribeWorks.WebApi.Features.Cleanup.Engine;

// Reads the model's numbered lines back (D15): "[12] text", or "¶ [12] text" when the line starts a paragraph. A line whose
// number is not in the part, is repeated, or has no text is ignored, so its segment keeps its raw text. Never throws.
public static partial class CleanupReplyParser
{
    public sealed record Line(string Text, bool ParagraphStart);

    public static IReadOnlyDictionary<int, Line> Parse(string? reply, IReadOnlySet<int> validIndexes)
    {
        var found = new Dictionary<int, Line>();
        var repeated = new HashSet<int>();
        foreach (var line in (reply ?? "").Split('\n'))
        {
            var match = LineRegex().Match(line);
            if (!match.Success || !int.TryParse(match.Groups["n"].Value, out var index) || !validIndexes.Contains(index))
            {
                continue;
            }
            if (found.ContainsKey(index))
            {
                repeated.Add(index);
                continue;
            }
            var text = match.Groups["text"].Value.Trim();
            var paragraph = match.Groups["pre"].Success || text.StartsWith('¶');
            text = text.TrimStart('¶', ' ');
            if (text.Length > 0)
            {
                found[index] = new Line(text, paragraph);
            }
        }
        foreach (var index in repeated)
        {
            found.Remove(index);
        }
        return found;
    }

    [GeneratedRegex(@"^\s*(?<pre>¶)?\s*\[(?<n>\d{1,9})\]\s*(?<text>.*)$")]
    private static partial Regex LineRegex();
}
