namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// What happens after a try: the delivery's status, the next try, and the webhook's failing or turned-off state (contract H7).
public interface IDeliveryOutcome
{
    Task AfterAttemptAsync(string deliveryId, AttemptResult result, bool isRedelivery);
}
