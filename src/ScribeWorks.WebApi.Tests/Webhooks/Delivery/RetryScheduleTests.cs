using ScribeWorks.WebApi.Features.Webhooks.Delivery;

namespace ScribeWorks.WebApi.Tests.Webhooks.Delivery;

[TestFixture]
public class RetryScheduleTests
{
    private static readonly DateTimeOffset NOW = new(2026, 12, 5, 10, 0, 0, TimeSpan.Zero);

    [Test]
    public async Task Schedule_WhenDue_ShouldBeTakenOnce()
    {
        var schedule = new InMemoryRetrySchedule();
        await schedule.ScheduleAsync("msg_late", NOW.AddMinutes(2));
        await schedule.ScheduleAsync("msg_b", NOW.AddMinutes(-1));
        await schedule.ScheduleAsync("msg_a", NOW.AddMinutes(-5));

        (await schedule.TakeDueAsync(NOW)).ShouldBe(["msg_a", "msg_b"]);
        (await schedule.TakeDueAsync(NOW)).ShouldBeEmpty();
        (await schedule.TakeDueAsync(NOW.AddMinutes(2))).ShouldBe(["msg_late"]);
    }

    [Test]
    public async Task Schedule_WhenScheduledAgain_ShouldMoveTheTry()
    {
        var schedule = new InMemoryRetrySchedule();
        await schedule.ScheduleAsync("msg_a", NOW.AddHours(1));
        await schedule.ScheduleAsync("msg_a", NOW.AddHours(-1));

        (await schedule.TakeDueAsync(NOW)).ShouldBe(["msg_a"]);
    }

    [Test]
    public async Task Schedule_WhenRemoved_ShouldBeTakenByTheRemoverOnly()
    {
        var schedule = new InMemoryRetrySchedule();
        await schedule.ScheduleAsync("msg_a", NOW.AddMinutes(-1));

        (await schedule.RemoveAsync("msg_a")).ShouldBeTrue();
        (await schedule.RemoveAsync("msg_a")).ShouldBeFalse();
        (await schedule.TakeDueAsync(NOW)).ShouldBeEmpty();
    }

    [Test]
    public async Task Schedule_WhenTwoTakeAtOnce_ShouldGiveEachDeliveryToOne()
    {
        var schedule = new InMemoryRetrySchedule();
        for (var i = 0; i < 200; i++)
        {
            await schedule.ScheduleAsync($"msg_{i}", NOW);
        }

        var taken = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => Task.Run(() => schedule.TakeDueAsync(NOW))));

        taken.SelectMany(t => t).Count().ShouldBe(200);
        taken.SelectMany(t => t).Distinct().Count().ShouldBe(200);
    }
}
