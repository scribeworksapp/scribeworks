using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Tests.Live.Scale;

namespace ScribeWorks.WebApi.Tests.Redis;

// The Redis event queue against a real Redis (CI's backend job runs one; the fixture is skipped where there is none).
[RequiresTestRedis]
[TestFixture]
public class RedisEventQueueTests
{
    [Test]
    public async Task Queue_WhenTwoReaders_ShouldDeliverEachEventOnce()
    {
        using var redis = RedisKit.NewConnection();
        var first = new RedisEventQueue(redis);
        var second = new RedisEventQueue(redis);
        var sent = Enumerable.Range(0, 40).Select(n => $"event-{n}").ToList();
        foreach (var json in sent)
        {
            await first.EnqueueAsync(json, CancellationToken.None);
        }

        using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        var got = new List<string>();
        var all = new TaskCompletionSource();
        var readers = new[] { first, second }.Select(queue => Task.Run(async () =>
        {
            await foreach (var json in queue.ReadAllAsync(stop.Token))
            {
                lock (got)
                {
                    got.Add(json);
                    if (got.Count == sent.Count)
                    {
                        all.TrySetResult();
                        stop.Cancel();
                    }
                }
            }
        }, CancellationToken.None)).ToList();
        await Task.WhenAll(readers);

        all.Task.IsCompleted.ShouldBeTrue("the readers did not get every event within 5 seconds");
        got.Count.ShouldBe(sent.Count);
        got.Order().ShouldBe(sent.Order());
    }

    [Test]
    public async Task Queue_WhenEnqueuedBeforeAReaderStarts_ShouldStillArrive()
    {
        using var redis = RedisKit.NewConnection();
        var queue = new RedisEventQueue(redis);
        await queue.EnqueueAsync("one", CancellationToken.None);
        await queue.EnqueueAsync("two", CancellationToken.None);

        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        var got = await RedisKit.TakeAsync(new RedisEventQueue(redis), 2, timeout.Token);

        got.ShouldBe(["one", "two"]);
    }

    [Test]
    [CancelAfter(10000)]
    public async Task Queue_WhenReaderIsCancelled_ShouldStopWithoutError()
    {
        using var redis = RedisKit.NewConnection();
        using var stop = new CancellationTokenSource();
        var reader = RedisKit.TakeAsync(new RedisEventQueue(redis), 1, stop.Token);

        await stop.CancelAsync();

        (await reader).ShouldBeEmpty();
    }
}
