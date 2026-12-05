using System.Text.Json;
using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Events;

// Reads the event queue and hands each event to every IEventOutlet, in one DI scope per event (contract H1). An outlet
// that throws is logged, with ids only, and the others still get the event. A message that can't be read, or a scope whose
// outlets can't be built, is logged and skipped, so one bad event never stops the loop. With no outlets the queue just drains.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class EventDispatcher(EventQueueProvider queues, IServiceScopeFactory scopes, ILogger<EventDispatcher> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var json in queues.Current.ReadAllAsync(stoppingToken))
        {
            RecordingEvent e;
            try
            {
                e = JsonSerializer.Deserialize<RecordingEvent>(json, EventJson.Options)
                    ?? throw new JsonException("The message is JSON null.");
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                // Ids only: never the text, nor the exception, whose message can quote it (so S6667 is off here).
#pragma warning disable S6667
                logger.LogError("Skipped an unreadable event message of {Length} characters ({Error})", json.Length, ex.GetType().Name);
#pragma warning restore S6667
                continue;
            }

            try
            {
                await DispatchAsync(e, stoppingToken);
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogError(ex, "Could not dispatch event {EventId} ({EventType}) for recording {RecordingId}", e.Id, e.Type, e.RecordingId);
            }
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
