using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Stub: nothing is sent yet.
[RegisterPerRequest(For = typeof(IDeliverySender))]
public sealed class DeliverySender : IDeliverySender
{
    // S1135 flags the marker below as an error; it stays until the real sender replaces this class's body.
#pragma warning disable S1135
    // TODO: send the request, write the attempt row and hand the result to the outcome
    public Task<AttemptResult> SendAsync(string deliveryId, bool isRedelivery, CancellationToken ct)
        => throw new NotSupportedException("Sending deliveries is not built yet.");
#pragma warning restore S1135
}
