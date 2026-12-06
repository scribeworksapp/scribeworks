using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Tests.Live.Scale;

namespace ScribeWorks.WebApi.Tests.Redis;

// A connection to the test Redis under a key prefix of its own, so tests never see each other's keys.
internal static class RedisKit
{
    public static RedisConnection NewConnection(TimeProvider? clock = null)
        => new(
            new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            {
                [EventQueueProvider.REDIS_URL_SETTING] = $"{RequiresTestRedisAttribute.Url},channelPrefix=scribeworks-test-{Guid.NewGuid():N}",
            }).Build(),
            clock ?? TimeProvider.System,
            NullLogger<RedisConnection>.Instance);

    public static async Task<List<string>> TakeAsync(IEventQueue queue, int count, CancellationToken ct)
    {
        var got = new List<string>();
        try
        {
            await foreach (var json in queue.ReadAllAsync(ct))
            {
                got.Add(json);
                if (got.Count == count)
                {
                    break;
                }
            }
        }
        catch (OperationCanceledException)
        {
            // Cancelled: return what arrived.
        }
        return got;
    }
}
