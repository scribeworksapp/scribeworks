namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Makes one try at one delivery: one WebhookAttempt row, then IDeliveryOutcome (contract H7).
public interface IDeliverySender
{
    Task<AttemptResult> SendAsync(string deliveryId, bool isRedelivery, CancellationToken ct);
}
