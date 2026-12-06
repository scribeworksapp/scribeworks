using System.Net;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Redis;

// What SCRIBEWORKS_REDIS_URL switches, with no Redis needed: a closed port stands for a Redis that is down.
[TestFixture]
public class RedisSettingTests
{
    private const string CLOSED_PORT = "localhost:1";

    [Test]
    public void Providers_WhenSettingIsEmpty_ShouldStayInMemory()
    {
        var configuration = Configuration(null);
        var (queues, schedules) = Providers(configuration);

        queues.Current.ShouldBeOfType<InMemoryEventQueue>();
        schedules.Current.ShouldBeOfType<InMemoryRetrySchedule>();
        queues.Current.ShouldBeSameAs(queues.Current);

        // Blank is the same as unset.
        var (blankQueues, blankSchedules) = Providers(Configuration(""));
        blankQueues.Current.ShouldBeOfType<InMemoryEventQueue>();
        blankSchedules.Current.ShouldBeOfType<InMemoryRetrySchedule>();
    }

    [Test]
    public void Providers_WhenSettingIsSet_ShouldUseRedisWithoutConnecting()
    {
        var (queues, schedules) = Providers(Configuration(CLOSED_PORT));

        queues.Current.ShouldBeOfType<RedisEventQueue>();
        schedules.Current.ShouldBeOfType<RedisRetrySchedule>();
        queues.Current.ShouldBeSameAs(queues.Current);
        schedules.Current.ShouldBeSameAs(schedules.Current);
    }

    [Test]
    public async Task Schedule_WhenRedisIsDown_ShouldNotThrowAndTakeNothing()
    {
        var (_, schedules) = Providers(Configuration(CLOSED_PORT));

        await schedules.Current.ScheduleAsync("kept", DateTimeOffset.UnixEpoch);
        (await schedules.Current.TakeDueAsync(DateTimeOffset.UnixEpoch)).ShouldBeEmpty();
        (await schedules.Current.RemoveAsync("kept")).ShouldBeTrue();
        (await schedules.Current.RemoveAsync("kept")).ShouldBeFalse();
    }

    [Test]
    public async Task Queue_WhenRedisIsDown_ShouldDropTheEventWithoutThrowing()
    {
        var (queues, _) = Providers(Configuration(CLOSED_PORT));

        await Should.NotThrowAsync(async () => await queues.Current.EnqueueAsync("{}", CancellationToken.None));
    }

    [Test]
    public async Task Start_WhenRedisIsSet_ShouldLeavePendingEventsFileAlone()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var pending = Path.Combine(Path.GetDirectoryName(dbPath)!, EventDispatcher.PENDING_FILE);
            await File.WriteAllLinesAsync(pending, ["{\"left\":\"alone\"}"]);

            await using (var factory = TestAppFactory.Create(dbPath, "admin@example.test", new Microsoft.Extensions.Time.Testing.FakeTimeProvider(),
                new Dictionary<string, string?> { [EventQueueProvider.REDIS_URL_SETTING] = CLOSED_PORT }))
            {
                _ = factory.Server;
            }

            File.Exists(pending).ShouldBeTrue();
            (await File.ReadAllLinesAsync(pending)).ShouldBe(["{\"left\":\"alone\"}"]);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    private static IConfiguration Configuration(string? url)
        => new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { [EventQueueProvider.REDIS_URL_SETTING] = url }).Build();

    private static (EventQueueProvider, RetryScheduleProvider) Providers(IConfiguration configuration)
    {
        var redis = new RedisConnection(configuration, TimeProvider.System, NullLogger<RedisConnection>.Instance);
        return (new EventQueueProvider(configuration, redis), new RetryScheduleProvider(configuration, redis));
    }
}

// An upload never waits on Redis or fails because of it.
[TestFixture]
public class RedisDownUploadTests : RecordingsFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new(base.ExtraConfig) { [EventQueueProvider.REDIS_URL_SETTING] = "localhost:1" };

    [Test]
    public async Task Upload_WhenRedisIsDown_ShouldStillSucceed()
    {
        var started = TimeProvider.System.GetTimestamp();

        var id = await CreateAsync(Client, NewRequest("redis-down"));

        id.ShouldNotBe(Guid.Empty);
        TimeProvider.System.GetElapsedTime(started).ShouldBeLessThan(TimeSpan.FromSeconds(10));
        (await Client.GetAsync($"/api/recordings/{id}")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }
}
