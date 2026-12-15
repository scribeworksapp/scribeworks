using System.Globalization;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Recordings;

// The pre-formatted strings the browser shows. Times use the offset the phone sent in recordedAt.
public static class RecordingLabels
{
    private static readonly CultureInfo Culture = CultureInfo.InvariantCulture;

    public static string Source(SourceKind kind) => kind switch
    {
        SourceKind.Mic => "Phone mic",
        SourceKind.File => "File",
        _ => "Plaud",
    };

    public static string Kind(SourceKind kind) => kind.ToString().ToLowerInvariant();

    public static string Moment(DateTimeOffset moment, TimeSpan offset)
        => moment.ToOffset(offset).ToString("d MMM yyyy, HH:mm", Culture);

    // "5 Dec 2026, 08:31 · Pixel 8"; null when the moment was never sent. The phone part is dropped when unknown.
    public static string? Stamp(DateTimeOffset? moment, TimeSpan offset, string? phoneName, string phonePrefix)
    {
        if (moment == null)
        {
            return null;
        }

        var text = Moment(moment.Value, offset);
        return phoneName == null ? text : $"{text} {phonePrefix}{phoneName}";
    }

    // h:mm:ss, or m:ss under an hour.
    public static string Length(long durationMs)
    {
        var time = TimeSpan.FromMilliseconds(durationMs);
        return time.TotalHours >= 1
            ? $"{(int)time.TotalHours}:{time.Minutes:00}:{time.Seconds:00}"
            : $"{time.Minutes}:{time.Seconds:00}";
    }

    // HH:MM:SS, e.g. 00:01:47.
    public static string Clock(long startMs)
    {
        var time = TimeSpan.FromMilliseconds(startMs);
        return $"{(int)time.TotalHours:00}:{time.Minutes:00}:{time.Seconds:00}";
    }

    // mm:ss, or h:mm:ss past an hour (the plain-text transcript export).
    public static string Time(long startMs)
    {
        var time = TimeSpan.FromMilliseconds(startMs);
        return time.TotalHours >= 1
            ? $"{(int)time.TotalHours}:{time.Minutes:00}:{time.Seconds:00}"
            : $"{time.Minutes:00}:{time.Seconds:00}";
    }

    // "<ext> · <size>", e.g. "m4a · 27.1 MB".
    public static string Audio(string contentType, long bytes) => $"{Extension(contentType)} · {Size(bytes)}";

    // The file name Download audio saves under: the title and the type's extension.
    public static string DownloadName(string title, string contentType) => $"{title}.{Extension(contentType)}";

    public static string Extension(string contentType) => contentType switch
    {
        "audio/mp4" => "m4a",
        "audio/ogg" => "ogg",
        "audio/mpeg" => "mp3",
        _ => "wav",
    };

    public static string Size(long bytes)
    {
        string[] units = ["B", "KB", "MB", "GB", "TB"];
        var value = (double)bytes;
        var unit = 0;
        while (value >= 1024 && unit < units.Length - 1)
        {
            value /= 1024;
            unit++;
        }
        return unit == 0 ? $"{bytes} B" : $"{value.ToString("0.0", Culture)} {units[unit]}";
    }

    public static int Words(IEnumerable<string> texts)
        => texts.Sum(text => text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Length);
}
