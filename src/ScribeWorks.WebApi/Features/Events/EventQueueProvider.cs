using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Events;

// Picks the event queue (contract H1): in-memory unless SCRIBEWORKS_REDIS_URL is set. The setting is read on each call, so a
// test host's config override is honoured.
[RegisterSingleton]
public sealed class EventQueueProvider(IConfiguration configuration)
{
    public const string REDIS_URL_SETTING = "SCRIBEWORKS_REDIS_URL";

    private readonly InMemoryEventQueue _inMemory = new();

    // S1135 flags the marker below as an error; it stays until the Redis queue replaces the throw.
#pragma warning disable S1135
    public IEventQueue Current => configuration[REDIS_URL_SETTING] is { Length: > 0 }
        // TODO: the Redis queue
        ? throw new NotSupportedException("The Redis event queue is not built yet: unset SCRIBEWORKS_REDIS_URL.")
        : _inMemory;
#pragma warning restore S1135
}
