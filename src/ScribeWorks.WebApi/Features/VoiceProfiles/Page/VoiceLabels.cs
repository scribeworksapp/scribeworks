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

    private const string DATE_FORMAT = "d MMM yyyy";

    public static string Retention(int unusedMonths) => $"Deleted automatically if you don't sign in for {Months(unusedMonths)}.";

    public static string Deleted(DateTimeOffset at)
        => $"Your server's admin turned voice profiles off on {Date(at)}, which deleted every voice print.";

    public static VoiceProfileSummary Summary(DateTimeOffset madeAt, int speechMs, DateTimeOffset expiresAt, string signedName, DateTimeOffset signedAt)
        => new(
            $"Made {Date(madeAt)}",
            $"Read a passage · {(int)Math.Round(speechMs / 1000.0)} s of speech",
            $"Deleted on {Date(expiresAt)} if you don't sign in before then · Voice profiles and the law",
            $"Signed by {signedName} on {Date(signedAt)}");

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
