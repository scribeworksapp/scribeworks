namespace ScribeWorks.WebApi.Features.Events;

// Carries serialised events from the bus to the dispatcher (contract H1). EventQueueProvider picks the implementation.
public interface IEventQueue
{
    ValueTask EnqueueAsync(string json, CancellationToken ct);

    IAsyncEnumerable<string> ReadAllAsync(CancellationToken ct);
}
