using ScribeWorks.WebApi.Features.Events;
using StackExchange.Redis;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// The retry schedule shared by every server (D10, D20): a Redis sorted set scored by due time in Unix milliseconds. TakeDueAsync
// reads and removes in one Lua script, so two servers never take the same retry. A try taken by a server that then dies is lost,
// as with the event list: there is no claim and no recovery list (D10, D17).
//
// When Redis can't be reached, ScheduleAsync logs the delivery id and keeps the try in this process, then puts it into Redis on
// the next call that finds Redis back. So a delivery saved as Retrying isn't left with nothing scheduled while this server runs.
public sealed class RedisRetrySchedule(RedisConnection redis) : IRetrySchedule
{
    // Takes up to 500 ids due at or before ARGV[1], removing them in the same step.
    private const string TAKE_DUE = """
        local ids = redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', ARGV[1], 'LIMIT', 0, 500)
        if #ids > 0 then redis.call('ZREM', KEYS[1], unpack(ids)) end
        return ids
        """;

    private readonly Lock _lock = new();
    private readonly Dictionary<string, DateTimeOffset> _unsent = [];

    public async Task ScheduleAsync(string deliveryId, DateTimeOffset dueAt)
    {
        try
        {
            var db = await redis.DatabaseAsync();
            await db.SortedSetAddAsync(redis.RetriesKey, deliveryId, dueAt.ToUnixTimeMilliseconds());
            lock (_lock)
            {
                _unsent.Remove(deliveryId);
            }
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            lock (_lock)
            {
                _unsent[deliveryId] = dueAt;
            }
            redis.ReportDown("scheduling a retry", ex);
            redis.Logger.LogError(ex, "Could not put the retry of delivery {DeliveryId} on the Redis schedule; it is kept here and tried again", deliveryId);
        }
    }

    public async Task<IReadOnlyList<string>> TakeDueAsync(DateTimeOffset now)
    {
        try
        {
            var db = await redis.DatabaseAsync();
            await FlushUnsentAsync(db);

            var result = await db.ScriptEvaluateAsync(TAKE_DUE, [redis.RetriesKey], [now.ToUnixTimeMilliseconds()]);
            return ((RedisValue[]?)result ?? []).Select(id => id.ToString()).ToList();
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // The pump asks again in 15 seconds; nothing is taken while Redis is down.
            redis.ReportDown("reading the retry schedule", ex);
            return [];
        }
    }

    public async Task<bool> RemoveAsync(string deliveryId)
    {
        bool wasUnsent;
        lock (_lock)
        {
            wasUnsent = _unsent.Remove(deliveryId);
        }

        try
        {
            var db = await redis.DatabaseAsync();
            return await db.SortedSetRemoveAsync(redis.RetriesKey, deliveryId) || wasUnsent;
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            redis.ReportDown("removing a retry", ex);
            redis.Logger.LogError(ex, "Could not remove the retry of delivery {DeliveryId} from the Redis schedule", deliveryId);
            return wasUnsent;
        }
    }

    private async Task FlushUnsentAsync(IDatabase db)
    {
        KeyValuePair<string, DateTimeOffset>[] unsent;
        lock (_lock)
        {
            unsent = [.. _unsent];
        }

        foreach (var (id, dueAt) in unsent)
        {
            await db.SortedSetAddAsync(redis.RetriesKey, id, dueAt.ToUnixTimeMilliseconds());
            lock (_lock)
            {
                _unsent.Remove(id);
            }
        }
    }
}
