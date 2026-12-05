using Agoda.IoC.Core;
using Microsoft.AspNetCore.WebUtilities;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Webhooks;

// Sends a test event to a webhook now.
public interface IWebhookTester
{
    Task<TestResultView> SendAsync(string id, string eventType, CancellationToken ct);
}

[RegisterPerRequest(For = typeof(IWebhookTester))]
public class WebhookTester(
    IWebhookAccess access,
    AppDbContext db,
    IPayloadBuilder payloads,
    IDeliverySender sender,
    ICurrentUser currentUser,
    TimeProvider clock) : IWebhookTester
{
    public const string TEST_EVENT = "webhook.test";

    public const string TEST_TITLE = "Test recording";

    public const string DELIVERED_HINT = "The test used a made-up recording. It doesn't change this webhook's status.";

    public async Task<TestResultView> SendAsync(string id, string eventType, CancellationToken ct)
    {
        var webhook = await access.FindAsync(id);
        if (!EventTypes.All.Contains(eventType))
        {
            throw new BadRequestException(WebhookInputChecks.UNKNOWN_EVENT);
        }

        var now = clock.GetUtcNow();
        var delivery = new WebhookDelivery
        {
            Id = WebhookIds.NewDelivery(),
            WebhookId = webhook.Id,
            EventId = EventIds.New(now),
            EventType = TEST_EVENT,
            RecordingTitle = TEST_TITLE,
            OwnerName = await OwnerNameAsync(),
            Body = payloads.Test(eventType, webhook),
            Status = DeliveryStatus.Sending,
            IsTest = true,
            CreatedAt = now,
        };
        db.WebhookDeliveries.Add(delivery);
        await db.SaveChangesAsync(ct);

        var result = await sender.SendAsync(delivery.Id, isRedelivery: false, ct);
        return new TestResultView(result.Delivered, StatusLabel(result), result.Delivered ? DELIVERED_HINT : HintFor(result), delivery.Id);
    }

    private async Task<string> OwnerNameAsync()
        => currentUser.Id is { } userId ? (await db.Users.FindAsync(userId))?.Name ?? "" : "";

    // "Delivered · 200 in 142 ms", "Failed · 404 in 88 ms", "Failed · timeout in 10.0 s".
    private static string StatusLabel(AttemptResult result)
    {
        var took = WebhookLabels.Duration(result.DurationMs);
        return result.Delivered
            ? $"Delivered · {result.StatusCode} in {took}"
            : $"Failed · {result.StatusCode?.ToString() ?? result.Error ?? "no answer"} in {took}";
    }

    private static string HintFor(AttemptResult result) => result.StatusCode switch
    {
        404 => "The receiver says the URL doesn't exist. Check for a missing slash at the end.",
        401 or 403 => "The receiver turned us away. Check that it doesn't need a password or a key we don't send.",
        { } code => $"The receiver answered {code} {ReasonPhrases.GetReasonPhrase(code)}".TrimEnd() + $". Check the address, and that the receiver is running.",
        null when result.Error is { } error && error.Contains("timeout", StringComparison.OrdinalIgnoreCase)
            => "The receiver didn't answer in 10 seconds. Check that it is running and fast enough to reply.",
        _ => "We couldn't reach the receiver. Check the address, and that the receiver is running.",
    };
}
