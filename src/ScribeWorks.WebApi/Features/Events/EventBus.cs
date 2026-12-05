using System.Text.Json;
using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Events;

// Puts an event on the queue (contract H1). The dispatcher hands it to the outlets later, off the request.
public interface IEventBus
{
    ValueTask PublishAsync(RecordingEvent e, CancellationToken ct = default);
}

[RegisterSingleton(For = typeof(IEventBus))]
public sealed class EventBus(EventQueueProvider queues) : IEventBus
{
    public ValueTask PublishAsync(RecordingEvent e, CancellationToken ct = default)
        => queues.Current.EnqueueAsync(JsonSerializer.Serialize(e, EventJson.Options), ct);
}
