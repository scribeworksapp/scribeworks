using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Webhooks;

// Sends one past delivery again.
public interface IRedelivery
{
    Task<DeliveryDetailView> SendAsync(string id, string deliveryId, CancellationToken ct);
}

[RegisterPerRequest(For = typeof(IRedelivery))]
public class Redelivery(IWebhookAccess access, AppDbContext db, RetryScheduleProvider schedules, IDeliverySender sender, IDeliveryLog log) : IRedelivery
{
    public const string NOT_FOUND = "Delivery not found.";

    public const string SKIPPED = "A skipped delivery has nothing to send.";

    // It works on a webhook that is off or turned off too: the owner is asking for it.
    public async Task<DeliveryDetailView> SendAsync(string id, string deliveryId, CancellationToken ct)
    {
        var webhook = await access.FindAsync(id);
        var status = await db.WebhookDeliveries.AsNoTracking()
            .Where(d => d.Id == deliveryId && d.WebhookId == webhook.Id)
            .Select(d => (DeliveryStatus?)d.Status)
            .SingleOrDefaultAsync(ct) ?? throw new NotFoundException(NOT_FOUND);
        if (status == DeliveryStatus.Skipped)
        {
            throw new ConflictException(SKIPPED);
        }

        // A waiting retry is dropped, so the pump doesn't send the same delivery a second time. Redeliver sends either way.
        await schedules.Current.RemoveAsync(deliveryId);
        await sender.SendAsync(deliveryId, true, ct);
        return await log.DetailAsync(webhook.Id, deliveryId);
    }
}
