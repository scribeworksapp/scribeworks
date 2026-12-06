using System.Globalization;
using System.Text.RegularExpressions;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// get_transcript's arithmetic, with no data access: reading a time argument, the 15-minute window a page covers, the cursor
// that starts the next page and the m:ss labels. Argument errors are BadRequestExceptions that name the argument.
public static partial class TranscriptPaging
{
    public const long PAGE_MS = 15 * 60 * 1000;

    private const int MAX_DIGITS = 9;

    // No time or cursor may point past 100 hours into a recording: anything later is an argument error, not an overflow.
    public const long MAX_MS = 100L * 60 * 60 * 1000;

    // The part of a recording one page covers: [StartMs, EndMs). ReachesPageEnd is false when the caller's `to` cut it short.
    public sealed record Window(long StartMs, long EndMs, bool ReachesPageEnd);

    // Seconds ("90" or "90.5"), m:ss or h:mm:ss, as milliseconds.
    public static long ParseTime(string argument, string value)
    {
        var text = value.Trim();
        if (SecondsPattern().Match(text) is { Success: true } seconds && seconds.Groups[1].Length <= MAX_DIGITS)
        {
            return Capped(argument, (long)Math.Round(double.Parse(text, CultureInfo.InvariantCulture) * 1000));
        }

        if (ClockPattern().Match(text) is { Success: true } clock && clock.Groups[1].Length <= MAX_DIGITS)
        {
            var hasHours = clock.Groups[3].Success;
            var hours = hasHours ? long.Parse(clock.Groups[1].Value, CultureInfo.InvariantCulture) : 0;
            var minutes = long.Parse(clock.Groups[hasHours ? 2 : 1].Value, CultureInfo.InvariantCulture);
            var secs = long.Parse(clock.Groups[hasHours ? 3 : 2].Value, CultureInfo.InvariantCulture);
            if ((hasHours && minutes > 59) || secs > 59)
            {
                throw Bad(argument);
            }

            return Capped(argument, ((hours * 60 + minutes) * 60 + secs) * 1000);
        }

        throw Bad(argument);
    }

    // The window of a page that starts at startMs, cut short at toMs when that is sooner than 15 minutes on.
    public static Window WindowOf(long startMs, long? toMs)
    {
        if (toMs is { } to && to <= startMs)
        {
            throw new BadRequestException("to must be after from.");
        }

        var pageEnd = startMs + PAGE_MS;
        return toMs is { } stop && stop < pageEnd
            ? new Window(startMs, stop, false)
            : new Window(startMs, pageEnd, true);
    }

    // The cursor that starts the page after this one: its start in milliseconds. Null when the window was cut short by `to`,
    // or nothing in the recording starts at or after the window's end.
    public static string? NextCursor(Window window, bool anythingAfter)
        => window.ReachesPageEnd && anythingAfter ? window.EndMs.ToString(CultureInfo.InvariantCulture) : null;

    public static long ParseCursor(string cursor)
        => long.TryParse(cursor, NumberStyles.None, CultureInfo.InvariantCulture, out var ms) && ms <= MAX_MS
            ? ms
            : throw new BadRequestException("cursor is not one this tool gave. Use the nextCursor of the previous page.");

    // How many pages get_transcript returns for a recording of this length: one at least.
    public static int PageCount(long durationMs) => (int)Math.Max(1, (durationMs + PAGE_MS - 1) / PAGE_MS);

    // m:ss, or h:mm:ss from an hour; whole seconds, rounded down.
    public static string Label(long ms)
    {
        var time = TimeSpan.FromMilliseconds(ms);
        return time.TotalHours >= 1
            ? $"{(long)time.TotalHours}:{time.Minutes:00}:{time.Seconds:00}"
            : $"{time.Minutes}:{time.Seconds:00}";
    }

    private static long Capped(string argument, long ms) => ms <= MAX_MS ? ms : throw Bad(argument);

    private static BadRequestException Bad(string argument)
        => new($"{argument} must be seconds, m:ss or h:mm:ss, such as 90, 1:30 or 1:02:05.");

    [GeneratedRegex(@"^(\d+)(\.\d+)?$")]
    private static partial Regex SecondsPattern();

    [GeneratedRegex(@"^(\d+):(\d{1,2})(?::(\d{1,2}))?$")]
    private static partial Regex ClockPattern();
}
