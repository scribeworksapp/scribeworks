using Agoda.IoC.Core;
using Microsoft.Extensions.Logging.Abstractions;

namespace ScribeWorks.WebApi.Features.Events;

// Picks the event queue (contract H1): in-memory unless SCRIBEWORKS_REDIS_URL is set, then the Redis list. The setting is read
// on each call, so a test host's config override is honoured. Each queue is made once, so the bus and the dispatcher always
// get the same one.
[RegisterSingleton]
public sealed class EventQueueProvider(IConfiguration configuration, RedisConnection? redis = null)
{
    public const string REDIS_URL_SETTING = "SCRIBEWORKS_REDIS_URL";

    private readonly InMemoryEventQueue _inMemory = new();

    // The connection is optional so a host that only uses the in-memory queue (a test that swaps the provider) can build one
    // from the configuration alone.
    private readonly Lazy<RedisEventQueue> _redisQueue = new(() => new RedisEventQueue(
        redis ?? new RedisConnection(configuration, TimeProvider.System, NullLogger<RedisConnection>.Instance)));

    public IEventQueue Current => configuration[REDIS_URL_SETTING] is { Length: > 0 } ? _redisQueue.Value : _inMemory;
}
