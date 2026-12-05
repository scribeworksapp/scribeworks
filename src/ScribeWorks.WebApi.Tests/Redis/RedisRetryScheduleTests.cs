using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Tests.Live.Scale;

namespace ScribeWorks.WebApi.Tests.Redis;

// The Redis retry schedule against a real Redis, with two schedules on one connection standing for two servers.
[RequiresTestRedis]
[TestFixture]
public class RedisRetryScheduleTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 5, 10, 0, 0, TimeSpan.Zero);

    [Test]
    public async Task Schedule_WhenTwoTakersRace_ShouldGiveEachRetryToOne()
    {
        using var redis = RedisKit.NewConnection();
        var a = new RedisRetrySchedule(redis);
        var b = new RedisRetrySchedule(redis);
        var ids = Enumerable.Range(0, 200).Select(n => $"delivery-{n}").ToList();
        foreach (var id in ids)
        {
            await a.ScheduleAsync(id, Now.AddSeconds(-1));
        }

        var taken = await Task.WhenAll(
            Enumerable.Range(0, 8).Select(n => Task.Run(() => (n % 2 == 0 ? a : b).TakeDueAsync(Now))));

        var all = taken.SelectMany(t => t).ToList();
        all.Count.ShouldBe(ids.Count);
        all.Order().ShouldBe(ids.Order());
    }

    [Test]
    public async Task Schedule_WhenNotYetDue_ShouldWaitAndComeOutOldestFirst()
    {
        using var redis = RedisKit.NewConnection();
        var schedule = new RedisRetrySchedule(redis);
        await schedule.ScheduleAsync("later", Now.AddMinutes(1));
        await schedule.ScheduleAsync("second", Now.AddSeconds(-1));
        await schedule.ScheduleAsync("first", Now.AddSeconds(-5));

        (await schedule.TakeDueAsync(Now)).ShouldBe(["first", "second"]);
        (await schedule.TakeDueAsync(Now)).ShouldBeEmpty();
        (await schedule.TakeDueAsync(Now.AddMinutes(2))).ShouldBe(["later"]);
    }

    [Test]
    public async Task Schedule_WhenScheduledAgain_ShouldMoveTheTry()
    {
        using var redis = RedisKit.NewConnection();
        var schedule = new RedisRetrySchedule(redis);
        await schedule.ScheduleAsync("moved", Now.AddHours(1));
        await schedule.ScheduleAsync("moved", Now.AddSeconds(-1));

        (await schedule.TakeDueAsync(Now)).ShouldBe(["moved"]);
    }

    [Test]
    public async Task Schedule_WhenRemoved_ShouldNotComeDue()
    {
        using var redis = RedisKit.NewConnection();
        var schedule = new RedisRetrySchedule(redis);
        await schedule.ScheduleAsync("gone", Now.AddSeconds(-1));

        (await schedule.RemoveAsync("gone")).ShouldBeTrue();
        (await schedule.RemoveAsync("gone")).ShouldBeFalse();
        (await schedule.TakeDueAsync(Now)).ShouldBeEmpty();
    }
}
