using System.Globalization;
using ScribeWorks.WebApi.Features.Agents.Activity;
using ScribeWorks.WebApi.Features.Agents.Settings.Views;

namespace ScribeWorks.WebApi.Features.Agents.Settings;

// The pre-formatted strings Settings › Agents shows. Times are in UTC, like the rest of the server's labels.
public static class AgentLabels
{
    public const string NOT_USED = "Not used yet";

    private static readonly CultureInfo Culture = CultureInfo.InvariantCulture;

    // "Tue 2 Dec", with the year added when it is not the year of now.
    public static string Day(DateTimeOffset moment, DateTimeOffset now)
    {
        var utc = moment.UtcDateTime;
        return utc.ToString(utc.Year == now.UtcDateTime.Year ? "ddd d MMM" : "ddd d MMM yyyy", Culture);
    }

    // "Today 10:41", "Yesterday 16:02", or "Mon 1 Dec 16:02" for anything older.
    public static string When(DateTimeOffset moment, DateTimeOffset now)
    {
        var time = moment.UtcDateTime.ToString("HH:mm", Culture);
        var days = DateOnly.FromDateTime(now.UtcDateTime).DayNumber - DateOnly.FromDateTime(moment.UtcDateTime).DayNumber;
        return days switch
        {
            0 => $"Today {time}",
            1 => $"Yesterday {time}",
            _ => $"{Day(moment, now)} {time}",
        };
    }

    public static string LastUsed(DateTimeOffset? lastUsedAt, DateTimeOffset now) => lastUsedAt is { } at ? When(at, now) : NOT_USED;

    // "Claude used today 10:41": the agent used most recently, or null when none has been used (the caller says "Not used yet" then).
    public static string? Summary(string? name, DateTimeOffset? lastUsedAt, DateTimeOffset now)
    {
        if (name == null || lastUsedAt is not { } at)
        {
            return null;
        }
        var when = When(at, now);
        var lower = when.StartsWith("Today", StringComparison.Ordinal) || when.StartsWith("Yesterday", StringComparison.Ordinal)
            ? string.Concat(char.ToLowerInvariant(when[0]), when[1..])
            : when;
        return $"{name} used {lower}";
    }

    public static string Result(ActivityResult result) => result switch
    {
        ActivityResult.Ok => "OK",
        ActivityResult.NotAllowed => "Not allowed",
        ActivityResult.NotFound => "Not found",
        _ => "Failed",
    };
}
