using System.Globalization;
using Microsoft.AspNetCore.WebUtilities;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Features.Webhooks;

// The words the delivery log shows for a delivery and for each of its tries (H4). Times are UTC labels; nothing here builds a date
// for the browser.
public static class DeliveryLabels
{
    public const string DELIVERED = "delivered";

    public const string RETRYING = "retrying";

    public const string FAILED = "failed";

    public const string SKIPPED = "skipped";

    public const string TEST = "test";

    public const string SENDING = "sending";

    public const string NO_VALUE = "–";

    public const int MAX_TRIES = 4;

    // The waits after the first, second and third failed try.
    private static readonly string[] NextTryWaits = ["1 minute", "1 hour", "6 hours"];

    public static StatusView Status(WebhookDelivery delivery) => delivery.Status switch
    {
        DeliveryStatus.Sending => new StatusView(SENDING, "Sending"),
        DeliveryStatus.Delivered => delivery.IsTest ? new StatusView(TEST, "Test · delivered") : new StatusView(DELIVERED, "Delivered"),
        DeliveryStatus.Retrying => new StatusView(RETRYING, RetryingLabel(delivery.NextTryAt)),
        DeliveryStatus.Failed => delivery.IsTest ? new StatusView(TEST, "Test · failed") : new StatusView(FAILED, "Failed"),
        _ => new StatusView(SKIPPED, $"Skipped · {delivery.SkipReason ?? "opted out"}"),
    };

    // The status code, the error word ("timeout"), or a dash when nothing came back.
    public static string Http(int? statusCode, string? error)
        => statusCode?.ToString(CultureInfo.InvariantCulture) ?? error ?? NO_VALUE;

    public static string Duration(long? milliseconds) => milliseconds is { } ms ? WebhookLabels.Duration(ms) : NO_VALUE;

    // "3 of 4" while tries are being used up or after they were, and the plain count ("1") when the first try worked.
    public static string Tries(WebhookDelivery delivery)
    {
        var running = delivery.Status is DeliveryStatus.Retrying or DeliveryStatus.Failed;
        return !delivery.IsTest && (running || delivery.Tries > 1)
            ? $"{delivery.Tries} of {MAX_TRIES}"
            : delivery.Tries.ToString(CultureInfo.InvariantCulture);
    }

    // A skipped delivery sent nothing and one still being sent can't be sent again.
    public static bool CanRedeliver(WebhookDelivery delivery) => delivery.Status is not (DeliveryStatus.Skipped or DeliveryStatus.Sending);

    public static bool IsSuccess(WebhookAttempt attempt) => attempt.Error == null && attempt.StatusCode is >= 200 and <= 299;

    // "502 Bad Gateway", or the error ("timeout") when the receiver never answered.
    public static string Reason(WebhookAttempt attempt)
        => attempt.StatusCode is { } code
            ? $"{code} {ReasonPhrases.GetReasonPhrase(code)}".TrimEnd()
            : attempt.Error ?? "no answer";

    // "OK. Done.", or what went wrong and what happens next: "Service Unavailable. Next try in 1 minute."
    public static string Note(WebhookAttempt attempt, bool isTest)
    {
        if (IsSuccess(attempt))
        {
            return "OK. Done.";
        }

        var what = What(attempt);
        var retries = !isTest && !attempt.IsRedelivery && attempt.Number < MAX_TRIES;
        return retries ? $"{what}. Next try in {NextTryWaits[attempt.Number - 1]}." : $"{what}. No more tries.";
    }

    private static string What(WebhookAttempt attempt)
    {
        if (attempt.StatusCode is { } code)
        {
            return ReasonPhrases.GetReasonPhrase(code) is { Length: > 0 } phrase ? phrase : $"Status {code}";
        }

        return attempt.Error == "timeout" ? "No answer within 10 seconds" : Sentence(attempt.Error ?? "No answer");
    }

    // The after value of the next page: the creation time and id of the last row shown.
    public static string Cursor(WebhookDelivery last)
        => WebEncoders.Base64UrlEncode(System.Text.Encoding.UTF8.GetBytes($"{last.CreatedAt.UtcTicks}|{last.Id}"));

    public static bool TryReadCursor(string cursor, out DateTimeOffset createdAt, out string id)
    {
        createdAt = default;
        id = "";
        try
        {
            var parts = System.Text.Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(cursor)).Split('|', 2);
            if (parts.Length != 2 || !long.TryParse(parts[0], NumberStyles.None, CultureInfo.InvariantCulture, out var ticks)
                || ticks > DateTimeOffset.MaxValue.Ticks)
            {
                return false;
            }

            createdAt = new DateTimeOffset(ticks, TimeSpan.Zero);
            id = parts[1];
            return true;
        }
        catch (FormatException)
        {
            return false;
        }
    }

    private static string RetryingLabel(DateTimeOffset? nextTryAt)
        => nextTryAt is { } at ? $"Retrying at {at.ToUniversalTime().ToString("HH:mm", CultureInfo.InvariantCulture)} UTC" : "Retrying";

    private static string Sentence(string text) => char.ToUpperInvariant(text[0]) + text[1..];
}
