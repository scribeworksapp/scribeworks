using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Stub: nothing decides yet.
[RegisterPerRequest(For = typeof(IDeliveryOutcome))]
public sealed class DeliveryOutcome : IDeliveryOutcome
{
    // S1135 flags the marker below as an error; it stays until the real outcome rules replace this class's body.
#pragma warning disable S1135
    // TODO: set the delivery's status, schedule the next try and count failures
    public Task AfterAttemptAsync(string deliveryId, AttemptResult result, bool isRedelivery)
        => throw new NotSupportedException("Delivery outcomes are not built yet.");
#pragma warning restore S1135
}
