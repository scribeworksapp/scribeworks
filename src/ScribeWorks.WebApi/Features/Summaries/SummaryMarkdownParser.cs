using System.Text.RegularExpressions;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Summaries.Contracts;

namespace ScribeWorks.WebApi.Features.Summaries;

// Parses the one stored summary format (C3), written by the engine and by hand edits. It takes anything a person can type and never throws:
// "## Section" headings, bullets "- text [mm:ss]" or "- **Owner:** text [mm:ss]" ("No owner said" for none), plain text as paragraphs.
// The text before the first heading counts as a first, unnamed section. The first section's paragraph is the overview; if it also has bullets
// they stay as a section under its heading. A bullet without a time is kept and has no link. A paragraph in any other section is one item without a time.
public static partial class SummaryMarkdownParser
{
    private const string NO_OWNER = "no owner said";

    public static ParsedSummary Parse(string? markdown)
    {
        var sections = new List<Section>();
        var current = new Section(null);
        var paragraph = new List<string>();
        foreach (var raw in (markdown ?? "").Split('\n'))
        {
            var line = raw.Trim();
            if (HeadingPattern().Match(line) is { Success: true } heading)
            {
                FlushParagraph(current, paragraph);
                sections.Add(current);
                current = new Section(heading.Groups[1].Value.Trim());
            }
            else if (BulletPattern().Match(line) is { Success: true } bullet)
            {
                FlushParagraph(current, paragraph);
                current.Entries.Add(ItemOf(bullet.Groups[1].Value));
            }
            else if (line.Length == 0)
            {
                FlushParagraph(current, paragraph);
            }
            else
            {
                paragraph.Add(line);
            }
        }

        FlushParagraph(current, paragraph);
        sections.Add(current);

        // An unnamed first section with nothing in it is just the start of the text.
        if (sections[0].Heading == null && sections[0].Entries.Count == 0 && sections.Count > 1)
        {
            sections.RemoveAt(0);
        }

        return Shape(sections);
    }

    private static ParsedSummary Shape(List<Section> sections)
    {
        var first = sections[0];
        var paragraphs = first.Entries.Where(e => !e.IsBullet).Select(e => e.Text).ToList();
        var overview = paragraphs.Count > 0 ? string.Join("\n\n", paragraphs) : null;
        var hasBullets = first.Entries.Any(e => e.IsBullet);
        var views = new List<SummarySectionView>();
        for (var i = 0; i < sections.Count; i++)
        {
            var section = sections[i];
            // Overview paragraphs leave the first section; what is left of it (bullets) stays under its heading.
            var entries = i == 0 ? section.Entries.Where(e => e.IsBullet).ToList() : section.Entries;
            if (i == 0 && !hasBullets)
            {
                continue;
            }

            if (entries.Count > 0 || section.Heading != null)
            {
                views.Add(new SummarySectionView(section.Heading ?? "Summary", entries.Select(e => e.Item).ToList()));
            }
        }

        return new ParsedSummary(overview, views);
    }

    private static void FlushParagraph(Section section, List<string> paragraph)
    {
        if (paragraph.Count == 0)
        {
            return;
        }

        section.Entries.Add(new Entry(new SummaryItemView(string.Join(" ", paragraph), null, false, null, null, null), IsBullet: false));
        paragraph.Clear();
    }

    private static Entry ItemOf(string content)
    {
        int? atMs = null;
        string? atLabel = null;
        var text = content.Trim();
        if (TimePattern().Match(text) is { Success: true } time)
        {
            var hours = time.Groups[1].Success ? int.Parse(time.Groups[1].Value) : 0;
            var ms = (((hours * 60) + int.Parse(time.Groups[2].Value)) * 60 + int.Parse(time.Groups[3].Value)) * 1000L;
            if (ms <= int.MaxValue)
            {
                atMs = (int)ms;
                atLabel = RecordingLabels.Time(ms);
                text = text[..time.Index].TrimEnd();
            }
        }

        string? owner = null;
        var noOwnerSaid = false;
        if (OwnerPattern().Match(text) is { Success: true } who)
        {
            var name = who.Groups[1].Value.Trim();
            noOwnerSaid = name.Equals(NO_OWNER, StringComparison.OrdinalIgnoreCase);
            owner = noOwnerSaid ? null : name;
            text = who.Groups[2].Value.Trim();
        }

        // Temporary: matched to the recording's speakers where the card is built, so OwnerSpeakerId stays null
        return new Entry(new SummaryItemView(text, owner, noOwnerSaid, atMs, atLabel, null), IsBullet: true);
    }

    [GeneratedRegex(@"^#{1,6}\s+(.*?)\s*#*\s*$")]
    private static partial Regex HeadingPattern();

    [GeneratedRegex(@"^[-*+]\s+(.*)$")]
    private static partial Regex BulletPattern();

    // A trailing [mm:ss] or [h:mm:ss].
    [GeneratedRegex(@"\s*\[(?:(\d{1,3}):)?(\d{1,2}):(\d{2})\]\s*$")]
    private static partial Regex TimePattern();

    // **Owner:** text, or **Owner**: text.
    [GeneratedRegex(@"^\*\*(.+?)(?::\*\*|\*\*:)\s*(.*)$", RegexOptions.Singleline)]
    private static partial Regex OwnerPattern();

    private sealed record Entry(SummaryItemView Item, bool IsBullet)
    {
        public string Text => Item.Text;
    }

    private sealed class Section(string? heading)
    {
        public string? Heading { get; } = heading;

        internal List<Entry> Entries { get; } = [];
    }
}
