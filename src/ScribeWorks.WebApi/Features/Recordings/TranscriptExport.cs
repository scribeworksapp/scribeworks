using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Recordings;

// Renders a transcript the caller may read (owner or viewer) as txt, md, srt or vtt. A recording the caller may not read, or a deleted one, is a 404, an
// unknown format or version a 400. Version is "raw" (also when absent: exactly the text as transcribed) or "clean" (the clean text, a 404 when
// the recording has none).
public interface ITranscriptExport
{
    Task<TranscriptFile> ExportAsync(Guid id, string? format, string? version = null);
}

[RegisterPerRequest(For = typeof(ITranscriptExport))]
public partial class TranscriptExport(AppDbContext db, IRecordingAccess access, ICleanupViews cleanup) : ITranscriptExport
{
    public async Task<TranscriptFile> ExportAsync(Guid id, string? format, string? version = null)
    {
        var chosen = format?.Trim().ToLowerInvariant();
        if (chosen is not ("txt" or "md" or "srt" or "vtt"))
        {
            throw new BadRequestException("Format must be one of txt, md, srt, vtt.");
        }

        var chosenVersion = version?.Trim().ToLowerInvariant();
        if (chosenVersion is not (null or "" or "raw" or "clean"))
        {
            throw new BadRequestException("Version must be raw or clean.", "version");
        }

        var recording = (await access.ForReadAsync(id)).Recording;
        var segments = await db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == id).OrderBy(s => s.StartMs).ThenBy(s => s.Index).ToListAsync();
        HashSet<int>? paragraphStarts = null;
        if (chosenVersion == "clean")
        {
            var clean = await cleanup.CleanTextAsync(id) ?? throw new NotFoundException("This recording has no clean text yet.");
            foreach (var segment in segments.Where(s => clean.ContainsKey(s.Index)))
            {
                segment.Text = clean[segment.Index];
            }
            paragraphStarts = [.. await db.CleanSegments.AsNoTracking().Where(s => s.RecordingId == id && s.ParagraphStart).Select(s => s.Index).ToListAsync()];
        }
        var speakers = await db.Speakers.AsNoTracking().Where(s => s.RecordingId == id).ToDictionaryAsync(s => s.Id);
        var lines = segments.Select(s => ToLine(s, speakers)).ToList();

        var (text, contentType) = chosen switch
        {
            "txt" => (Plain(lines, paragraphStarts), "text/plain"),
            "md" => (Markdown(recording, lines, paragraphStarts), "text/markdown"),
            "srt" => (string.Join("\n", lines.Select((l, i) => $"{i + 1}\n{Stamp(l.Segment.StartMs, ',')} --> {Stamp(l.Segment.EndMs, ',')}\n{(l.Label == null ? "" : l.Label + ": ")}{l.Segment.Text}\n")), "application/x-subrip"),
            _ => ("WEBVTT\n\n" + string.Join("\n", lines.Select(l => $"{Stamp(l.Segment.StartMs, '.')} --> {Stamp(l.Segment.EndMs, '.')}\n{Voice(l)}\n")), "text/vtt"),
        };
        return new TranscriptFile(new UTF8Encoding(false).GetBytes(text + "\n"), $"{contentType}; charset=utf-8", $"{SafeName(recording.Title)}.{chosen}");
    }

    // Clean text without speakers reads in paragraphs: segments run on in a paragraph, and a blank line separates paragraphs.
    private static List<List<Line>> Paragraphs(List<Line> lines, HashSet<int> starts)
    {
        var paragraphs = new List<List<Line>>();
        foreach (var line in lines)
        {
            if (paragraphs.Count == 0 || starts.Contains(line.Segment.Index))
            {
                paragraphs.Add([]);
            }
            paragraphs[^1].Add(line);
        }
        return paragraphs;
    }

    private static string Plain(List<Line> lines, HashSet<int>? paragraphStarts)
    {
        if (lines.All(l => l.Label == null) && paragraphStarts != null)
        {
            return string.Join("\n\n", Paragraphs(lines, paragraphStarts).Select(p => string.Join(' ', p.Select(l => l.Segment.Text))));
        }

        if (lines.All(l => l.Label == null))
        {
            return string.Join('\n', lines.Select(l => l.Segment.Text));
        }

        // Each turn starts with its speaker's label; lines of the same speaker follow without one. Turns are separated by a blank line.
        return string.Join("\n\n", Turns(lines).Select(turn => string.Join('\n', turn.Select((l, i) => i == 0 && l.Label != null ? $"{l.Label}: {l.Segment.Text}" : l.Segment.Text))));
    }

    private static string Markdown(Recording r, List<Line> lines, HashSet<int>? paragraphStarts)
    {
        var output = new List<string>
        {
            $"# {r.Title}",
            "",
            $"- Source: {RecordingLabels.Source(r.SourceKind)}",
            $"- Recorded: {RecordingLabels.Moment(r.RecordedAt, r.RecordedOffset)}",
            $"- Length: {RecordingLabels.Length(r.DurationMs)}",
            $"- Words: {r.Words}",
            "",
        };
        if (lines.All(l => l.Label == null) && paragraphStarts != null)
        {
            output.AddRange(Paragraphs(lines, paragraphStarts).SelectMany((p, i) => (i > 0 ? new[] { "" } : []).Append($"[{RecordingLabels.Time(p[0].Segment.StartMs)}] {string.Join(' ', p.Select(l => l.Segment.Text))}")));
            return string.Join('\n', output);
        }

        if (lines.All(l => l.Label == null))
        {
            output.AddRange(lines.Select(l => $"[{RecordingLabels.Time(l.Segment.StartMs)}] {l.Segment.Text}"));
            return string.Join('\n', output);
        }

        var turns = Turns(lines);
        for (var i = 0; i < turns.Count; i++)
        {
            if (i > 0)
            {
                output.Add("");
            }

            if (turns[i][0].Label is { } label)
            {
                output.Add($"**{label}**");
                output.Add("");
            }

            output.AddRange(turns[i].Select(l => $"[{RecordingLabels.Time(l.Segment.StartMs)}] {l.Segment.Text}"));
        }

        return string.Join('\n', output);
    }

    private static List<List<Line>> Turns(List<Line> lines)
    {
        var turns = new List<List<Line>>();
        foreach (var line in lines)
        {
            if (turns.Count > 0 && turns[^1][0].SpeakerId == line.SpeakerId)
            {
                turns[^1].Add(line);
            }
            else
            {
                turns.Add([line]);
            }
        }

        return turns;
    }

    // A WebVTT voice tag: <v Name>text</v>. The name and text are escaped for the characters VTT reserves.
    private static string Voice(Line line)
        => line.Label == null ? VttEscape(line.Segment.Text) : $"<v {VttEscape(line.Label)}>{VttEscape(line.Segment.Text)}</v>";

    private static string VttEscape(string value) => value.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;");

    private static Line ToLine(RecordingSegment segment, Dictionary<Guid, Speaker> speakers)
        => EffectiveSpeakers.Of(segment, speakers) is { } speakerId ? new Line(segment, speakerId, SpeakerLabel.Of(speakers[speakerId])) : new Line(segment, null, null);

    // Turns follow the speaker, not the label: two people who share a name stay apart.
    private sealed record Line(RecordingSegment Segment, Guid? SpeakerId, string? Label);

    // HH:MM:SS,mmm (srt) or HH:MM:SS.mmm (vtt).
    private static string Stamp(long ms, char separator)
    {
        var time = TimeSpan.FromMilliseconds(ms);
        return string.Create(CultureInfo.InvariantCulture, $"{(int)time.TotalHours:00}:{time.Minutes:00}:{time.Seconds:00}{separator}{time.Milliseconds:000}");
    }

    private static string SafeName(string title)
    {
        var cleaned = UnsafeFileNameChars().Replace(title, "_").Trim(' ', '.');
        return cleaned.Length == 0 ? "recording" : cleaned;
    }

    [GeneratedRegex("[\\\\/:*?\"<>|\\p{Cc}]")]
    private static partial Regex UnsafeFileNameChars();
}
