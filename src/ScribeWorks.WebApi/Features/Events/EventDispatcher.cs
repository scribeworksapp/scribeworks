using System.Text.Json;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Events;

// Reads the event queue and hands each event to every IEventOutlet, in one DI scope per event (contract H1). An outlet
// that throws is logged, with ids only, and the others still get the event. A message that can't be read, or a scope whose
// outlets can't be built, is logged and skipped, so one bad event never stops the loop. With no outlets the queue just drains.
// With the in-memory queue, events still waiting when the host stops are written to pending-events.jsonl beside the database
// and put back before the loop starts again (D32). With Redis the queue lives outside this process, so none of that runs.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class EventDispatcher(EventQueueProvider queues, IConfiguration configuration, IServiceScopeFactory scopes, ILogger<EventDispatcher> logger) : BackgroundService
{
    public const string PENDING_FILE = "pending-events.jsonl";

    public override async Task StartAsync(CancellationToken cancellationToken)
    {
        await RestorePendingAsync(cancellationToken);
        await base.StartAsync(cancellationToken);
    }

    // Runs once the loop has ended, so nothing is reading and nothing is lost between the save and the stop.
    public override async Task StopAsync(CancellationToken cancellationToken)
    {
        await base.StopAsync(cancellationToken);
        await SavePendingAsync(cancellationToken);
    }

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

    private string PendingPath => Path.Combine(
        Path.GetDirectoryName(Path.GetFullPath(configuration[DataProtectionSetup.DB_PATH_SETTING] ?? DataProtectionSetup.DEFAULT_DB_PATH))!,
        PENDING_FILE);

    private async Task SavePendingAsync(CancellationToken ct)
    {
        if (queues.Current is not InMemoryEventQueue queue)
        {
            return;
        }

        var pending = queue.TakeAllQueued();
        if (pending.Count == 0)
        {
            return;
        }

        try
        {
            await File.WriteAllLinesAsync(PendingPath, pending, ct);
            logger.LogInformation("Saved {Count} queued events to {File}", pending.Count, PENDING_FILE);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Could not save {Count} queued events to {File}; they are lost", pending.Count, PENDING_FILE);
        }
    }

    private async Task RestorePendingAsync(CancellationToken ct)
    {
        if (queues.Current is not InMemoryEventQueue queue || !File.Exists(PendingPath))
        {
            return;
        }

        try
        {
            var lines = (await File.ReadAllLinesAsync(PendingPath, ct)).Where(line => line.Length > 0).ToList();
            foreach (var line in lines)
            {
                await queue.EnqueueAsync(line, ct);
            }
            File.Delete(PendingPath);
            logger.LogInformation("Put back {Count} queued events from {File}", lines.Count, PENDING_FILE);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "Could not read {File}; the events in it are not sent", PENDING_FILE);
        }
    }
}
