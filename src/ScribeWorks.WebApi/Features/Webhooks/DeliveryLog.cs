using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;

namespace ScribeWorks.WebApi.Features.Webhooks;

// A webhook's delivery log: a page of deliveries, and one delivery with its tries.
public interface IDeliveryLog
{
    Task<DeliveriesPageView> PageAsync(string id, string? filter, string? eventType, Guid? recording, string? after);

    Task<DeliveryDetailView> DetailAsync(string id, string deliveryId);
}

[RegisterPerRequest(For = typeof(IDeliveryLog))]
public class DeliveryLog(IWebhookAccess access) : IDeliveryLog
{
    // S1135 flags the markers below as errors; they stay until the log is built.
#pragma warning disable S1135
    public async Task<DeliveriesPageView> PageAsync(string id, string? filter, string? eventType, Guid? recording, string? after)
    {
        await access.FindAsync(id);
        throw new NotSupportedException(); // TODO: a page of the delivery log
    }

    public async Task<DeliveryDetailView> DetailAsync(string id, string deliveryId)
    {
        await access.FindAsync(id);
        throw new NotSupportedException(); // TODO: one delivery with its tries
    }
#pragma warning restore S1135
}
