using System.Globalization;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Page;

/// <summary>The words on the voice profile page (V2), formatted on the server so the SPA never builds a date. Dates are UTC.</summary>
public static class VoiceLabels
{
    public const string OFF = "Voice profiles are turned off on this server.";

    public const string RECONSENT = "What you agreed to has changed. Matching is paused until you sign again.";

    public const string HAS_IT = "Has it";

    public const string GETS_IT = "Gets it at next sync";

    public const string REMOVES_IT = "Removes it at next sync";

    public const string NOT_USED_UNTIL_SIGN = "not used until you sign";

    public const string OWN_RECORDINGS = "Nobody else's recordings are compared with your voice.";

    public const string EVERYONE_UNSIGNED = "You'd be named when you speak in a colleague's recording. You sign for this first.";

    public const string SHARED_PAUSED = "Paused. Your admin has turned shared matching off, so you're named in your own recordings only. Your choice starts again if they turn it back on.";

    public const string SHARED_CHANGED = "What you signed for everyone's recordings has changed. You're named in your own recordings only until you sign again.";

    private const string DATE_FORMAT = "d MMM yyyy";

    public static string Retention(int unusedMonths) => $"Deleted automatically if you don't sign in for {Months(unusedMonths)}.";

    public static string Deleted(DateTimeOffset at)
        => $"Your server's admin turned voice profiles off on {Date(at)}, which deleted every voice print.";

    // others is the people with an account besides this person.
    public static string EveryoneRecordings(int others) => others switch
    {
        <= 0 => "Yours, and recordings made by people who join later.",
        1 => "Yours, and recordings made by the 1 other person here today.",
        _ => $"Yours, and recordings made by the {others} other people here today.",
    };

    // sharedAt is when they signed for everyone's recordings; together is true when that was the same signature as their own.
    public static string Signed(string signedName, DateTimeOffset signedAt, DateTimeOffset? sharedAt = null, bool together = false)
        => sharedAt switch
        {
            null => $"Signed by {signedName} on {Date(signedAt)}",
            _ when together => $"Signed by {signedName} on {Date(signedAt)}, also for everyone's recordings",
            _ => $"Signed by {signedName} on {Date(signedAt)}, and on {Date(sharedAt.Value)} for everyone's recordings",
        };

    public static VoiceProfileSummary Summary(
        DateTimeOffset madeAt, int speechMs, DateTimeOffset expiresAt, string signedName, DateTimeOffset signedAt, DateTimeOffset? sharedAt = null, bool together = false)
        => new(
            $"Made {Date(madeAt)}",
            $"Read a passage · {(int)Math.Round(speechMs / 1000.0)} s of speech",
            $"Deleted on {Date(expiresAt)} if you don't sign in before then · Voice profiles and the law",
            Signed(signedName, signedAt, sharedAt, together));

    public static string Synced(DateTimeOffset syncedAt, DateTimeOffset now)
    {
        var age = now - syncedAt;
        if (age < TimeSpan.FromMinutes(1))
        {
            return "Synced just now";
        }

        if (age < TimeSpan.FromHours(1))
        {
            return $"Synced {(int)age.TotalMinutes} min ago";
        }

        return age < TimeSpan.FromDays(1) ? $"Synced {(int)age.TotalHours} h ago" : $"Synced {Date(syncedAt)}";
    }

    private static string Date(DateTimeOffset time) => time.UtcDateTime.ToString(DATE_FORMAT, CultureInfo.InvariantCulture);

    private static string Months(int months) => months == 1 ? "1 month" : $"{months} months";
}
