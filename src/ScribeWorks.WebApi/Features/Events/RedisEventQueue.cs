using System.Runtime.CompilerServices;
using StackExchange.Redis;

namespace ScribeWorks.WebApi.Features.Events;

// The queue shared by every server (D10, D20): a Redis list. Enqueue pushes on the left and a reader pops from the right, one
// message at a time, so two servers never get the same event. An empty list is polled once a second by the clock. A Redis that
// can't be reached is logged and never throws out of Enqueue (the event is dropped, as D10 accepts) or ends the reader.
public sealed class RedisEventQueue(RedisConnection redis) : IEventQueue
{
    private static readonly TimeSpan PollEvery = TimeSpan.FromSeconds(1);

    public async ValueTask EnqueueAsync(string json, CancellationToken ct)
    {
        try
        {
            var db = await redis.DatabaseAsync();
            await db.ListLeftPushAsync(redis.EventsKey, json);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // The event is dropped; only its length is logged, never the text.
            redis.ReportDown("queueing an event", ex);
            redis.Logger.LogError(ex, "Dropped an event of {Length} characters: it could not be put on the Redis queue", json.Length);
        }
    }

    public async IAsyncEnumerable<string> ReadAllAsync([EnumeratorCancellation] CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            string? json = null;
            try
            {
                var db = await redis.DatabaseAsync();
                var popped = await db.ListRightPopAsync(redis.EventsKey);
                json = popped.HasValue ? popped.ToString() : null;
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                redis.ReportDown("reading the event queue", ex);
            }

            if (json != null)
            {
                yield return json;
                continue;
            }

            try
            {
                await Task.Delay(PollEvery, redis.Clock, ct);
            }
            catch (OperationCanceledException)
            {
                yield break;
            }
        }
    }
}
