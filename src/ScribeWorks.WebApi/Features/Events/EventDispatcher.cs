using System.Text.Json;
using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Events;

// Reads the event queue and hands each event to every IEventOutlet, in one DI scope per event (contract H1). An outlet
// that throws is logged, with ids only, and the others still get the event. With no outlets the queue just drains.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class EventDispatcher(EventQueueProvider queues, IServiceScopeFactory scopes, ILogger<EventDispatcher> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var json in queues.Current.ReadAllAsync(stoppingToken))
        {
            var e = JsonSerializer.Deserialize<RecordingEvent>(json, EventJson.Options)
                ?? throw new InvalidOperationException("The event queue held an empty event.");
            await DispatchAsync(e, stoppingToken);
        }
    }

    private async Task DispatchAsync(RecordingEvent e, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        foreach (var outlet in scope.ServiceProvider.GetServices<IEventOutlet>())
        {
            try
            {
                await outlet.HandleAsync(e, ct);
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                logger.LogError(ex, "Outlet {Outlet} failed on event {EventId} ({EventType}) for recording {RecordingId}", outlet.Name, e.Id, e.Type, e.RecordingId);
            }
        }
    }
}
