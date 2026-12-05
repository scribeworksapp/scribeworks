using System.Text;
using System.Text.RegularExpressions;

namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// Cleans what the model wrote into the stored C3 shape: only the template's headings (its casing), times past the end of the
// recording dropped from their bullet, bullets without a time kept. Text before the first heading goes under the template's
// first heading when the model left that heading out.
public static partial class SummaryMarkdownNormaliser
{
    public static string Normalise(string markdown, IReadOnlyList<TemplateSection> sections, long durationMs)
    {
        var known = sections.ToDictionary(s => s.Heading.Trim(), s => s.Heading.Trim(), StringComparer.OrdinalIgnoreCase);
        var output = new StringBuilder();
        string? current = sections.Count > 0 ? sections[0].Heading.Trim() : null;
        var keep = true;
        var started = false;
        var written = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var raw in markdown.Replace("\r", "").Split('\n'))
        {
            var line = raw.TrimEnd();
            if (HeadingPattern().Match(line) is { Success: true } heading)
            {
                var name = heading.Groups[1].Value.Trim();
                keep = known.TryGetValue(name, out var canonical);
                if (keep)
                {
                    current = canonical;
                    started = true;
                    if (written.Add(canonical!))
                    {
                        output.Append("## ").Append(canonical).Append('\n');
                    }
                }

                continue;
            }

            if (!keep || line.Trim().Length == 0 || FencePattern().IsMatch(line))
            {
                continue;
            }

            if (!started && current != null)
            {
                started = true;
                written.Add(current);
                output.Append("## ").Append(current).Append('\n');
            }

            output.Append(DropLateTime(line, durationMs)).Append('\n');
        }

        return output.ToString().TrimEnd('\n') + "\n";
    }

    private static string DropLateTime(string line, long durationMs)
    {
        var match = TimePattern().Match(line);
        if (!match.Success)
        {
            return line;
        }

        var hours = match.Groups[1].Success ? int.Parse(match.Groups[1].Value) : 0;
        var ms = (((hours * 60L) + int.Parse(match.Groups[2].Value)) * 60 + int.Parse(match.Groups[3].Value)) * 1000;
        return ms > durationMs ? line[..match.Index].TrimEnd() : line;
    }

    [GeneratedRegex(@"^#{1,6}\s+(.+?)\s*#*$")]
    private static partial Regex HeadingPattern();

    [GeneratedRegex(@"^\s*```")]
    private static partial Regex FencePattern();

    [GeneratedRegex(@"\s*\[(?:(\d+):)?(\d{1,2}):(\d{2})\]\s*$")]
    private static partial Regex TimePattern();
}
