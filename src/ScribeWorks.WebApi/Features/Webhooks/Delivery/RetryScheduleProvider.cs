using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Picks the retry schedule (contract H7), the way EventQueueProvider picks the event queue: in-memory unless
// SCRIBEWORKS_REDIS_URL is set. The setting is read on each call, so a test host's config override is honoured.
[RegisterSingleton]
public sealed class RetryScheduleProvider(IConfiguration configuration)
{
    private readonly InMemoryRetrySchedule _inMemory = new();

    // S1135 flags the marker below as an error; it stays until the Redis schedule replaces the throw.
#pragma warning disable S1135
    public IRetrySchedule Current => configuration[Events.EventQueueProvider.REDIS_URL_SETTING] is { Length: > 0 }
        // TODO: the Redis retry schedule
        ? throw new NotSupportedException("The Redis retry schedule is not built yet: unset SCRIBEWORKS_REDIS_URL.")
        : _inMemory;
#pragma warning restore S1135
}
