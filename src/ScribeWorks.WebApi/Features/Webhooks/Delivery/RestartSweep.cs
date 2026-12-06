using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// At start-up, with the in-memory schedule, puts back what the last run left waiting (D32): each Retrying delivery goes on
// the schedule at its NextTryAt (now if that has passed) and each one left Sending goes back due now. Nothing is marked
// Failed and nothing counts towards the 10. With Redis the schedule outlives the server, so this does nothing.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class RestartSweep(RetryScheduleProvider schedules, IConfiguration configuration, IServiceScopeFactory scopes, TimeProvider clock, ILogger<RestartSweep> logger) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        if (configuration[Events.EventQueueProvider.REDIS_URL_SETTING] is { Length: > 0 })
        {
            return;
        }

        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var waiting = await db.WebhookDeliveries.AsNoTracking()
                .Where(d => d.Status == DeliveryStatus.Retrying || d.Status == DeliveryStatus.Sending)
                .Select(d => new { d.Id, d.Status, d.NextTryAt })
                .ToListAsync(cancellationToken);

            var now = clock.GetUtcNow();
            foreach (var delivery in waiting)
            {
                var dueAt = delivery.Status == DeliveryStatus.Retrying && delivery.NextTryAt is { } next && next > now ? next : now;
                await schedules.Current.ScheduleAsync(delivery.Id, dueAt);
            }

            logger.LogInformation("Put {Count} waiting deliveries back on the retry schedule", waiting.Count);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "Could not put waiting deliveries back on the retry schedule");
        }
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
