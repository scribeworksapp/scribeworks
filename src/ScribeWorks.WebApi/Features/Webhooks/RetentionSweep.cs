using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Features.Webhooks;

// Once an hour, deletes deliveries made more than 30 days ago, with their tries (D8, D21). A real delete, not a soft one: the
// bodies can hold transcript text. Webhooks themselves are never touched. A failed round is logged and the next hour tries again,
// so the host never stops.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed partial class RetentionSweep(IServiceScopeFactory scopes, TimeProvider clock, ILogger<RetentionSweep> logger) : BackgroundService
{
    public static readonly TimeSpan PERIOD = TimeSpan.FromHours(1);

    public static readonly TimeSpan KEEP_FOR = TimeSpan.FromDays(30);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(PERIOD, clock);
        do
        {
            try
            {
                await SweepAsync(stoppingToken);
            }
            catch (Exception e) when (!stoppingToken.IsCancellationRequested)
            {
                LogRoundFailed(e);
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task SweepAsync(CancellationToken ct)
    {
        var cutoff = clock.GetUtcNow() - KEEP_FOR;
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.WebhookAttempts
            .Where(a => db.WebhookDeliveries.Any(d => d.Id == a.DeliveryId && d.CreatedAt < cutoff))
            .ExecuteDeleteAsync(ct);
        await db.WebhookDeliveries.Where(d => d.CreatedAt < cutoff).ExecuteDeleteAsync(ct);
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "The delivery log sweep failed; trying again next hour")]
    private partial void LogRoundFailed(Exception exception);
}
