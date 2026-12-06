using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;

namespace ScribeWorks.WebApi.Features.Webhooks;

// Tries every waiting retry of a webhook now.
public interface IRetryNow
{
    Task RunAsync(string id, CancellationToken ct);
}

[RegisterPerRequest(For = typeof(IRetryNow))]
public class RetryNow(IWebhookAccess access, AppDbContext db, RetryScheduleProvider schedules, IDeliverySender sender, ILogger<RetryNow> logger) : IRetryNow
{
    public async Task RunAsync(string id, CancellationToken ct)
    {
        var webhook = await access.FindAsync(id);
        var waiting = await db.WebhookDeliveries.AsNoTracking()
            .Where(d => d.WebhookId == webhook.Id && d.Status == DeliveryStatus.Retrying)
            .Select(d => d.Id)
            .ToListAsync(ct);

        foreach (var deliveryId in waiting)
        {
            // Whoever takes a try off the schedule sends it, so a try the pump already took isn't sent twice.
            if (await schedules.Current.RemoveAsync(deliveryId))
            {
                try
                {
                    await sender.SendAsync(deliveryId, false, ct);
                }
                catch (Exception ex) when (!ct.IsCancellationRequested)
                {
                    // One delivery that can't be sent doesn't stop the others, as in the pump.
                    logger.LogError(ex, "Retry now could not send delivery {DeliveryId}", deliveryId);
                }
            }
        }
    }
}
