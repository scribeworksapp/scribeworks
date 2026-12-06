using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Sends one try of a delivery (contract H6 and H7): reads the delivery again, checks the recording's opt-out and the address,
// posts the stored body with signed headers, writes the WebhookAttempt row and hands the result to IDeliveryOutcome, which
// owns the delivery's status, Tries and Last* fields and decides what happens next. It never logs a body, a secret or a signature.
[RegisterPerRequest(For = typeof(IDeliverySender))]
public sealed class DeliverySender(
    AppDbContext db,
    IHttpClientFactory httpClients,
    IAddressRules addressRules,
    IWebhookSigner signer,
    IWebhookSecrets secrets,
    IDeliveryOutcome outcome,
    TimeProvider clock,
    ILogger<DeliverySender> logger) : IDeliverySender
{
    public const string PRIVATE_ADDRESS = "private address";

    public const string TIMEOUT = "timeout";

    public const string CONNECTION_REFUSED = "connection refused";

    public const string CONNECTION_FAILED = "connection failed";

    public const string USER_AGENT = "ScribeWorks-Webhooks/1.0";

    private const int RESPONSE_BODY_LIMIT = 4096;

    public async Task<AttemptResult> SendAsync(string deliveryId, bool isRedelivery, CancellationToken ct)
    {
        var delivery = await db.WebhookDeliveries.SingleAsync(d => d.Id == deliveryId, ct);
        var webhook = await db.Webhooks.SingleAsync(w => w.Id == delivery.WebhookId, ct);

        if (await IsOptedOutAsync(delivery, ct))
        {
            delivery.Status = DeliveryStatus.Skipped;
            delivery.SkipReason = WebhookOutlet.OPTED_OUT;
            delivery.Body = null;
            delivery.NextTryAt = null;
            await db.SaveChangesAsync(ct);
            return new AttemptResult(false, null, WebhookOutlet.OPTED_OUT, 0);
        }

        // The delivery's Tries and Last* fields belong to IDeliveryOutcome; the try's number is counted from the attempt rows.
        var number = await db.WebhookAttempts.CountAsync(a => a.DeliveryId == delivery.Id, ct) + 1;
        var sentAt = clock.GetUtcNow();
        var attempt = new WebhookAttempt
        {
            Id = Guid.NewGuid(),
            DeliveryId = delivery.Id,
            Number = number,
            At = sentAt,
            Url = webhook.Url,
            RequestHeaders = "",
            IsRedelivery = isRedelivery,
        };

        AttemptResult result;
        if (await addressRules.ProblemAsync(webhook.Url, webhook.Scope) != null)
        {
            result = new AttemptResult(false, null, PRIVATE_ADDRESS, 0);
            attempt.Error = PRIVATE_ADDRESS;
        }
        else
        {
            result = await PostAsync(delivery, webhook, attempt, ct);
        }

        db.WebhookAttempts.Add(attempt);
        await db.SaveChangesAsync(ct);

        logger.LogInformation("Delivery {DeliveryId} try {Number} to webhook {WebhookId}: delivered {Delivered}, status {Status}",
            delivery.Id, number, webhook.Id, result.Delivered, result.StatusCode);
        await outcome.AfterAttemptAsync(delivery.Id, result, isRedelivery);
        return result;
    }

    // Test deliveries have no recording. Anything else is checked again before every try, retries and redeliveries too.
    private async Task<bool> IsOptedOutAsync(WebhookDelivery delivery, CancellationToken ct)
    {
        if (delivery.IsTest || delivery.RecordingId == null)
        {
            return false;
        }
        var sendToWebhooks = await db.Recordings.AsNoTracking()
            .Where(r => r.Id == delivery.RecordingId)
            .Select(r => (bool?)r.SendToWebhooks)
            .SingleOrDefaultAsync(ct);
        return sendToWebhooks == false;
    }

    private async Task<AttemptResult> PostAsync(WebhookDelivery delivery, Webhook webhook, WebhookAttempt attempt, CancellationToken ct)
    {
        using var request = BuildRequest(delivery, webhook, attempt.Number);
        attempt.RequestHeaders = HeaderLines(request.Headers, request.Content!.Headers);
        var client = httpClients.CreateClient(webhook.Scope == WebhookScope.Server ? WebhookHttp.SERVER_CLIENT : WebhookHttp.PERSONAL_CLIENT);
        var started = clock.GetTimestamp();
        try
        {
            using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
            attempt.StatusCode = (int)response.StatusCode;
            attempt.ResponseHeaders = HeaderLines(response.Headers, response.Content.Headers);
            attempt.ResponseBody = await ReadStartAsync(response.Content, ct);
            attempt.DurationMs = DurationSince(started);
            return new AttemptResult(response.IsSuccessStatusCode, attempt.StatusCode, null, (int)attempt.DurationMs);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return Failed(attempt, TIMEOUT, started);
        }
        catch (HttpRequestException ex)
        {
            var refused = ex.InnerException is SocketException { SocketErrorCode: SocketError.ConnectionRefused };
            return Failed(attempt, refused ? CONNECTION_REFUSED : CONNECTION_FAILED, started);
        }
    }

    private AttemptResult Failed(WebhookAttempt attempt, string error, long started)
    {
        attempt.Error = error;
        attempt.DurationMs = DurationSince(started);
        return new AttemptResult(false, null, error, (int)attempt.DurationMs);
    }

    private long DurationSince(long started) => (long)clock.GetElapsedTime(started).TotalMilliseconds;

    private HttpRequestMessage BuildRequest(WebhookDelivery delivery, Webhook webhook, int number)
    {
        var body = delivery.Body ?? "";
        var timestamp = clock.GetUtcNow().ToUnixTimeSeconds();
        var request = new HttpRequestMessage(HttpMethod.Post, webhook.Url)
        {
            Content = new StringContent(body, Encoding.UTF8),
        };
        request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        request.Headers.TryAddWithoutValidation("user-agent", USER_AGENT);
        request.Headers.TryAddWithoutValidation("webhook-id", delivery.Id);
        request.Headers.TryAddWithoutValidation("webhook-timestamp", timestamp.ToString());
        request.Headers.TryAddWithoutValidation("webhook-signature", signer.Sign(delivery.Id, timestamp, body, secrets.KeysOf(webhook)));
        request.Headers.TryAddWithoutValidation("scribeworks-event", EventNamed(delivery, body));
        request.Headers.TryAddWithoutValidation("scribeworks-attempt", number.ToString());
        return request;
    }

    // A test delivery is logged as webhook.test, but the receiver gets the event type the person chose: it is in the body.
    private static string EventNamed(WebhookDelivery delivery, string body)
    {
        if (!delivery.IsTest)
        {
            return delivery.EventType;
        }
        using var json = JsonDocument.Parse(body);
        return json.RootElement.GetProperty("type").GetString() ?? delivery.EventType;
    }

    private static string HeaderLines(HttpHeaders headers, HttpHeaders contentHeaders)
        => string.Join('\n', headers.Concat(contentHeaders).Select(h => $"{h.Key.ToLowerInvariant()}: {string.Join(", ", h.Value)}"));

    // Only the first 4 KB is kept, so a huge reply is never read whole.
    private static async Task<string> ReadStartAsync(HttpContent content, CancellationToken ct)
    {
        await using var stream = await content.ReadAsStreamAsync(ct);
        var buffer = new byte[RESPONSE_BODY_LIMIT];
        var read = 0;
        while (read < buffer.Length)
        {
            var n = await stream.ReadAsync(buffer.AsMemory(read), ct);
            if (n == 0)
            {
                break;
            }
            read += n;
        }
        return Encoding.UTF8.GetString(buffer, 0, read);
    }
}
