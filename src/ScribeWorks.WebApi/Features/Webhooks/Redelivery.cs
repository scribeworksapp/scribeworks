using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;

namespace ScribeWorks.WebApi.Features.Webhooks;

// Sends one past delivery again.
public interface IRedelivery
{
    Task<DeliveryDetailView> SendAsync(string id, string deliveryId, CancellationToken ct);
}

[RegisterPerRequest(For = typeof(IRedelivery))]
public class Redelivery(IWebhookAccess access) : IRedelivery
{
    public async Task<DeliveryDetailView> SendAsync(string id, string deliveryId, CancellationToken ct)
    {
        await access.FindAsync(id);
        // S1135 flags the marker below as an error; it stays until redelivery is built.
#pragma warning disable S1135
        throw new NotSupportedException(); // TODO: send the delivery again
#pragma warning restore S1135
    }
}
