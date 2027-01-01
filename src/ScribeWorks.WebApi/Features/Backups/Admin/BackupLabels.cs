using System.Globalization;

namespace ScribeWorks.WebApi.Features.Backups.Admin;

// How the page writes times, durations and counts.
public static class BackupLabels
{
    public const string NONE = "—";

    public const string STOPPED_RUN = "The server stopped during this backup.";

    // "1 Jan 2027, 02:00 UTC".
    public static string At(DateTimeOffset at) =>
        at.ToUniversalTime().ToString("d MMM yyyy, HH:mm 'UTC'", CultureInfo.InvariantCulture);

    // "9 s", "1 min 12 s" or "2 h 5 min".
    public static string Took(TimeSpan took)
    {
        var seconds = (long)took.TotalSeconds;
        return seconds switch
        {
            < 60 => $"{seconds} s",
            < 3600 => $"{seconds / 60} min {seconds % 60} s",
            _ => $"{seconds / 3600} h {seconds % 3600 / 60} min",
        };
    }

    // "1 file", "6 files".
    public static string Count(long count, string noun) =>
        $"{count.ToString(CultureInfo.InvariantCulture)} {noun}{(count == 1 ? "" : "s")}";
}
