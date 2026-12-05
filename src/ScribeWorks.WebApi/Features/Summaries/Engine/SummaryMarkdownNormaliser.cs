using System.Text.RegularExpressions;

namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// Cleans what the model wrote into the stored C3 shape: only the template's headings (its casing), times past the end of the
// recording dropped from their bullet, bullets without a time kept. Text before the first heading goes under the template's
// first heading when the model left that heading out. Times that are not a valid mm:ss or h:mm:ss (such as "[051:20]") are
// removed, lines that hold only a time or a list marker are dropped, and notes a combine left after the last section's
// bullets (a prose line, then more bullets) are dropped.
public static partial class SummaryMarkdownNormaliser
{
    public static string Normalise(string markdown, IReadOnlyList<TemplateSection> sections, long durationMs)
    {
        var known = sections.ToDictionary(s => s.Heading.Trim(), s => s.Heading.Trim(), StringComparer.OrdinalIgnoreCase);
        var output = new List<string>();
        var lastHeadingAt = -1;
        string? current = sections.Count > 0 ? sections[0].Heading.Trim() : null;
        var keep = true;
        var started = false;
        var written = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var raw in Tidy(markdown).Split('\n'))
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
                        lastHeadingAt = output.Count;
                        output.Add("## " + canonical);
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
                lastHeadingAt = output.Count;
                output.Add("## " + current);
            }

            output.Add(DropLateTime(line, durationMs));
        }

        DropLeftoverNotes(output, lastHeadingAt, sections.Count > 0 ? sections[0].Heading.Trim() : null);
        return string.Join('\n', output).TrimEnd('\n') + "\n";
    }

    // The clean-up that needs no template: garbled times out, lines with nothing but a time (or a bare list marker) out. The
    // engine runs it before the time fallback so the fallback times a bullet whose garbled time was removed.
    public static string Tidy(string markdown)
    {
        var lines = new List<string>();
        foreach (var raw in markdown.Replace("\r", "").Split('\n'))
        {
            var line = raw.TrimEnd();
            var cleaned = BracketPattern().Replace(line, match => IsValidTime(match.Groups[1].Value) ? match.Value : "").TrimEnd();
            if (cleaned != line && cleaned.Trim().Length == 0)
            {
                continue;
            }

            if (TimeOnlyPattern().IsMatch(cleaned) || MarkerOnlyPattern().IsMatch(cleaned))
            {
                continue;
            }

            lines.Add(cleaned);
        }

        return string.Join('\n', lines);
    }

    private static bool IsValidTime(string text) => ValidTimePattern().IsMatch(text);

    // A combine can leave part notes after the last section's bullets: a prose line (C3 allows prose only in the first
    // section) and then more bullets. The template says nothing about where such notes go, so they are dropped.
    private static void DropLeftoverNotes(List<string> output, int lastHeadingAt, string? firstHeading)
    {
        if (lastHeadingAt < 0 || string.Equals(output[lastHeadingAt][3..], firstHeading, StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        for (var i = lastHeadingAt + 1; i < output.Count; i++)
        {
            if (!BulletPattern().IsMatch(output[i]) && output.Skip(i + 1).Any(l => BulletPattern().IsMatch(l)))
            {
                output.RemoveRange(i, output.Count - i);
                return;
            }
        }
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

    [GeneratedRegex(@"[ \t]?\[([\d:,.\s]*\d:[\d:,.\s]*)\]")]
    private static partial Regex BracketPattern();

    [GeneratedRegex(@"^(?:\d{1,2}:[0-5]\d|\d{1,2}:[0-5]\d:[0-5]\d)$")]
    private static partial Regex ValidTimePattern();

    [GeneratedRegex(@"^\s*(?:[-*]\s+)?\[(?:\d{1,2}:)?\d{1,2}:\d{2}\][.,;]?\s*$")]
    private static partial Regex TimeOnlyPattern();

    [GeneratedRegex(@"^\s*[-*]\s*$")]
    private static partial Regex MarkerOnlyPattern();

    [GeneratedRegex(@"^\s*(?:[-*]|\d+\.)\s+")]
    private static partial Regex BulletPattern();

    [GeneratedRegex(@"^#{1,6}\s+(.+?)\s*#*$")]
    private static partial Regex HeadingPattern();

    [GeneratedRegex(@"^\s*```")]
    private static partial Regex FencePattern();

    [GeneratedRegex(@"\s*\[(?:(\d+):)?(\d{1,2}):(\d{2})\]\s*$")]
    private static partial Regex TimePattern();
}
