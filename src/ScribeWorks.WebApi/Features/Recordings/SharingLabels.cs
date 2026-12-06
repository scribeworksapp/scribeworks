using System.Globalization;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Recordings;

// The pre-formatted sharing strings the browser and phone show (C4, C5). Dates are shown in UTC, as "4 Dec", with the year
// added when it is not the year of `now`.
public static class SharingLabels
{
    private static readonly CultureInfo Culture = CultureInfo.InvariantCulture;

    // "Link" when anyone on the server can open it; else "Shared · N" for N people; else "Private".
    public static string For(LinkScope scope, int personShares)
    {
        if (scope == LinkScope.Server)
        {
            return "Link";
        }

        return personShares > 0 ? $"Shared · {personShares}" : "Private";
    }

    // "4 Dec · with you": a row someone shared with the caller by name.
    public static string WithYou(DateTimeOffset sharedAt, DateTimeOffset now) => $"{Day(sharedAt, now)} · with you";

    // "Link · 2 Dec": a row the caller opened through a server-wide link.
    public static string LinkOpened(DateTimeOffset openedAt, DateTimeOffset now) => $"Link · {Day(openedAt, now)}";

    // "Shared 4 Dec": on a viewer's page.
    public static string SharedOn(DateTimeOffset sharedAt, DateTimeOffset now) => $"Shared {Day(sharedAt, now)}";

    // "added 4 Dec": a person in the Share dialog.
    public static string Added(DateTimeOffset addedAt, DateTimeOffset now) => $"added {Day(addedAt, now)}";

    // "opened it today" or "opened 3 Dec"; null when they have not opened it.
    public static string? Opened(DateTimeOffset? openedAt, DateTimeOffset now)
    {
        if (openedAt == null)
        {
            return null;
        }

        return openedAt.Value.UtcDateTime.Date == now.UtcDateTime.Date ? "opened it today" : $"opened {Day(openedAt.Value, now)}";
    }

    private static string Day(DateTimeOffset moment, DateTimeOffset now)
    {
        var utc = moment.UtcDateTime;
        return utc.ToString(utc.Year == now.UtcDateTime.Year ? "d MMM" : "d MMM yyyy", Culture);
    }
}
