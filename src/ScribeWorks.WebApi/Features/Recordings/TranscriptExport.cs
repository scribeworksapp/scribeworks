using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Recordings;

// Renders the caller's transcript as txt, md, srt or vtt. A recording that is not the caller's or is deleted is a 404, an
// unknown format a 400.
public interface ITranscriptExport
{
    Task<TranscriptFile> ExportAsync(Guid id, string? format);
}

[RegisterPerRequest(For = typeof(ITranscriptExport))]
public partial class TranscriptExport(AppDbContext db, ICurrentUser currentUser) : ITranscriptExport
{
    public async Task<TranscriptFile> ExportAsync(Guid id, string? format)
    {
        var chosen = format?.Trim().ToLowerInvariant();
        if (chosen is not ("txt" or "md" or "srt" or "vtt"))
        {
            throw new BadRequestException("Format must be one of txt, md, srt, vtt.");
        }

        var userId = currentUser.Id ?? throw new InvalidOperationException("A recording is always reached by a signed-in person.");
        var recording = await db.Recordings.AsNoTracking().SingleOrDefaultAsync(r => r.Id == id && r.UserId == userId && r.DeletedAt == null)
            ?? throw new NotFoundException("Recording not found.");
        var segments = await db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == id).OrderBy(s => s.Index).ToListAsync();

        var (text, contentType) = chosen switch
        {
            "txt" => (string.Join('\n', segments.Select(s => s.Text)), "text/plain"),
            "md" => (Markdown(recording, segments), "text/markdown"),
            "srt" => (string.Join("\n", segments.Select((s, i) => $"{i + 1}\n{Stamp(s.StartMs, ',')} --> {Stamp(s.EndMs, ',')}\n{s.Text}\n")), "application/x-subrip"),
            _ => ("WEBVTT\n\n" + string.Join("\n", segments.Select(s => $"{Stamp(s.StartMs, '.')} --> {Stamp(s.EndMs, '.')}\n{s.Text}\n")), "text/vtt"),
        };
        return new TranscriptFile(new UTF8Encoding(false).GetBytes(text + "\n"), $"{contentType}; charset=utf-8", $"{SafeName(recording.Title)}.{chosen}");
    }

    private static string Markdown(Recording r, List<RecordingSegment> segments)
    {
        var lines = new List<string>
        {
            $"# {r.Title}",
            "",
            $"- Source: {RecordingLabels.Source(r.SourceKind)}",
            $"- Recorded: {RecordingLabels.Moment(r.RecordedAt, r.RecordedAt.Offset)}",
            $"- Length: {RecordingLabels.Length(r.DurationMs)}",
            $"- Words: {r.Words}",
            "",
        };
        lines.AddRange(segments.Select(s => $"[{RecordingLabels.Time(s.StartMs)}] {s.Text}"));
        return string.Join('\n', lines);
    }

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
