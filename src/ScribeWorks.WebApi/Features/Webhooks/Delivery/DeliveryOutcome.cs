using System.Net;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// What happens after a try (contract H7): the delivery's status and next try, and the webhook's failing or turned-off state.
// This class counts the try (Tries) and writes the Last* fields; the sender writes the attempt row.
[RegisterPerRequest(For = typeof(IDeliveryOutcome))]
public sealed class DeliveryOutcome(AppDbContext db, RetryScheduleProvider schedules, IWebhookNotifier notifier, TimeProvider clock) : IDeliveryOutcome
{
    // Four tries in all: the first, then retries after 1 minute, 1 hour and 6 hours.
    public static readonly TimeSpan[] RETRY_DELAYS = [TimeSpan.FromMinutes(1), TimeSpan.FromHours(1), TimeSpan.FromHours(6)];

    public const int MAX_TRIES = 4;

    // A webhook is turned off after this many deliveries in a row that used all their tries and failed.
    public const int TURN_OFF_AT = 10;

    public async Task AfterAttemptAsync(string deliveryId, AttemptResult result, bool isRedelivery)
    {
        var delivery = await db.WebhookDeliveries.SingleAsync(d => d.Id == deliveryId);
        var webhook = delivery.IsTest ? null : await db.Webhooks.SingleOrDefaultAsync(w => w.Id == delivery.WebhookId);
        var now = clock.GetUtcNow();

        if (!isRedelivery)
        {
            delivery.Tries++;
        }
        delivery.LastTryAt = now;
        delivery.LastStatusCode = result.StatusCode;
        delivery.LastDurationMs = result.DurationMs;
        delivery.LastError = result.Delivered ? null : Describe(result);
        delivery.NextTryAt = null;

        TimeSpan? retryIn = null;
        var turnedOff = false;
        if (result.Delivered)
        {
            delivery.Status = DeliveryStatus.Delivered;
            if (webhook != null)
            {
                webhook.ConsecutiveFailures = 0;
                webhook.FailingSince = null;
            }
        }
        else if (delivery.IsTest || isRedelivery)
        {
            delivery.Status = DeliveryStatus.Failed;
            webhook?.FailingSince ??= now;
        }
        else
        {
            webhook?.FailingSince ??= now;
            if (delivery.Tries < MAX_TRIES)
            {
                retryIn = RETRY_DELAYS[delivery.Tries - 1];
                delivery.Status = DeliveryStatus.Retrying;
                delivery.NextTryAt = now + retryIn;
            }
            else
            {
                delivery.Status = DeliveryStatus.Failed;
                turnedOff = CountFailedDelivery(webhook, delivery.LastError!, now);
            }
        }

        await db.SaveChangesAsync();

        if (retryIn != null)
        {
            await schedules.Current.ScheduleAsync(delivery.Id, delivery.NextTryAt!.Value);
        }
        if (turnedOff)
        {
            await notifier.TurnedOffAsync(webhook!);
        }
    }

    // True when this failure turned the webhook off.
    private static bool CountFailedDelivery(Webhook? webhook, string lastError, DateTimeOffset now)
    {
        if (webhook == null)
        {
            return false;
        }

        webhook.ConsecutiveFailures++;
        if (webhook.ConsecutiveFailures < TURN_OFF_AT || webhook.TurnedOffAt != null)
        {
            return false;
        }

        webhook.TurnedOffAt = now;
        webhook.TurnedOffReason = lastError;
        return true;
    }

    // The failure in words: "502 Bad Gateway", or the sender's phrase such as "connection timed out".
    private static string Describe(AttemptResult result)
    {
        if (result.StatusCode is { } code)
        {
            var phrase = Enum.IsDefined(typeof(HttpStatusCode), code) ? SplitWords(((HttpStatusCode)code).ToString()) : null;
            return phrase == null ? code.ToString() : $"{code} {phrase}";
        }

        return result.Error is { Length: > 0 } error ? error : "no reply";
    }

    // "BadGateway" -> "Bad Gateway"
    private static string SplitWords(string name)
        => string.Concat(name.Select((c, i) => i > 0 && char.IsUpper(c) ? " " + c : c.ToString()));
}
