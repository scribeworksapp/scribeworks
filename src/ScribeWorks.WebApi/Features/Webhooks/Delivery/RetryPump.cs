using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Sends each waiting retry when it comes due. Every 15 seconds it takes what is due off the schedule and sends each one in
// its own DI scope. A delivery whose webhook was turned off, switched off or deleted meanwhile becomes Failed without a request.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class RetryPump(RetryScheduleProvider schedules, IServiceScopeFactory scopes, TimeProvider clock, ILogger<RetryPump> logger) : BackgroundService
{
    public static readonly TimeSpan INTERVAL = TimeSpan.FromSeconds(15);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            await RunDueAsync(stoppingToken);
            try
            {
                await Task.Delay(INTERVAL, clock, stoppingToken);
            }
            catch (OperationCanceledException)
            {
                return;
            }
        }
    }

    private async Task RunDueAsync(CancellationToken ct)
    {
        IReadOnlyList<string> due;
        try
        {
            due = await schedules.Current.TakeDueAsync(clock.GetUtcNow());
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            logger.LogError(ex, "Could not read the retry schedule");
            return;
        }

        foreach (var deliveryId in due)
        {
            try
            {
                await SendAsync(deliveryId, ct);
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                logger.LogError(ex, "Could not send the retry of delivery {DeliveryId}", deliveryId);
            }
        }
    }

    private async Task SendAsync(string deliveryId, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var delivery = await db.WebhookDeliveries.SingleOrDefaultAsync(d => d.Id == deliveryId, ct);
        if (delivery is not { Status: DeliveryStatus.Retrying or DeliveryStatus.Sending })
        {
            return;
        }

        var webhook = await db.Webhooks.AsNoTracking().SingleOrDefaultAsync(w => w.Id == delivery.WebhookId, ct);
        var problem = WhyNotSent(webhook);
        if (problem != null)
        {
            delivery.Status = DeliveryStatus.Failed;
            delivery.NextTryAt = null;
            delivery.LastError = problem;
            await db.SaveChangesAsync(ct);
            return;
        }

        await scope.ServiceProvider.GetRequiredService<IDeliverySender>().SendAsync(deliveryId, false, ct);
    }

    private static string? WhyNotSent(Webhook? webhook) => webhook switch
    {
        null or { DeletedAt: not null } => "the webhook was deleted",
        { TurnedOffAt: not null } => "the webhook was turned off",
        { Active: false } => "the webhook was switched off",
        _ => null,
    };
}
