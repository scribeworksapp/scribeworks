using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Features.Webhooks;

// The words on a row of a webhooks list (H3).
public static class WebhookRowLabels
{
    private const string SKIPPED = "Skipped";

    private const string NO_CODE = "–";

    // The event types a webhook sends, in the order they were saved.
    public static IReadOnlyList<string> EventsOf(Webhook webhook) => webhook.Events.Split(',', StringSplitOptions.RemoveEmptyEntries);

    // The first type plus "+N": "summary.ready +1".
    public static string Events(Webhook webhook)
    {
        var events = EventsOf(webhook);
        return events.Count switch
        {
            0 => "",
            1 => events[0],
            _ => $"{events[0]} +{events.Count - 1}",
        };
    }

    // The URL without its scheme.
    public static string Url(string url)
    {
        var at = url.IndexOf("://", StringComparison.Ordinal);
        return at < 0 ? url : url[(at + 3)..];
    }

    // Just the host (and a port that isn't the default), for lines everyone sees.
    public static string Host(string url) => Uri.TryCreate(url, UriKind.Absolute, out var uri) ? uri.Authority : Url(url);

    public static string Content(Webhook webhook) => webhook.IncludeText ? "With the text" : "IDs and a link";

    // "200 · 5 Dec 2026, 10:41:07 UTC", the error word in place of the code, "Skipped", or null with no deliveries.
    public static string? LastDelivery(WebhookDelivery? delivery)
    {
        if (delivery == null)
        {
            return null;
        }
        if (delivery.Status == DeliveryStatus.Skipped)
        {
            return SKIPPED;
        }
        var outcome = delivery.LastStatusCode?.ToString() ?? delivery.LastError ?? NO_CODE;
        return $"{outcome} · {WebhookLabels.Time(delivery.LastTryAt ?? delivery.CreatedAt)}";
    }

    // "6 people".
    public static string People(int count) => count == 1 ? "1 person" : $"{count} people";

    // The banner for a webhook the server turned off, as web-banner text.
    public static (string Title, string Text) TurnedOff(Webhook webhook)
    {
        var failures = webhook.ConsecutiveFailures;
        var count = failures == 1 ? "1 delivery in a row failed" : $"{failures} deliveries in a row failed";
        var reason = string.IsNullOrWhiteSpace(webhook.TurnedOffReason) ? "" : $" ({webhook.TurnedOffReason})";
        var when = WebhookLabels.Time(webhook.TurnedOffAt!.Value);
        return (
            $"{webhook.Name} was turned off",
            $"{count}{reason}, so it stopped on {when}. Events since then were not kept for it.");
    }
}
