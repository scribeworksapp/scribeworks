using System.Globalization;

namespace ScribeWorks.WebApi.Features.Webhooks;

// The strings the screens show. The SPA and the phone never build a date, so times come from here as UTC labels.
public static class WebhookLabels
{
    private static readonly CultureInfo Culture = CultureInfo.InvariantCulture;

    // "5 Dec 2026, 10:41:07 UTC"
    public static string Time(DateTimeOffset moment)
        => moment.ToUniversalTime().ToString("d MMM yyyy, HH:mm:ss 'UTC'", Culture);

    // "142 ms" under a second, else "2.1 s".
    public static string Duration(long milliseconds)
        => milliseconds < 1000 ? $"{milliseconds} ms" : $"{(milliseconds / 1000.0).ToString("0.0", Culture)} s";
}
