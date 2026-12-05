using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Events;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Picks the retry schedule (contract H7), the way EventQueueProvider picks the event queue: in-memory unless
// SCRIBEWORKS_REDIS_URL is set, then the Redis sorted set. The setting is read on each call, so a test host's config override
// is honoured.
[RegisterSingleton]
public sealed class RetryScheduleProvider(IConfiguration configuration, RedisConnection redis)
{
    private readonly InMemoryRetrySchedule _inMemory = new();
    private readonly Lazy<RedisRetrySchedule> _redisSchedule = new(() => new RedisRetrySchedule(redis));

    public IRetrySchedule Current => configuration[EventQueueProvider.REDIS_URL_SETTING] is { Length: > 0 } ? _redisSchedule.Value : _inMemory;
}
