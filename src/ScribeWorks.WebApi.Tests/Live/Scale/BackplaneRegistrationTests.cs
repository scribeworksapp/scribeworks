using System.Net;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.StackExchangeRedis;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Live.Scale;

namespace ScribeWorks.WebApi.Tests.Live.Scale;

// Which hub lifetime manager a host runs with SCRIBEWORKS_REDIS_URL set or unset, read at run time like the rest of the
// app's config. No Redis is needed: the URL names a port nothing listens on, and neither the backplane nor the
// device-session-end subscriber stops the host when Redis can't be reached.
//
// The URL also makes EventQueueProvider throw (the Redis event queue isn't built yet), so the host here swaps in one that
// reads an empty config, which keeps the in-memory queue.
public sealed class BackplaneRegistrationTests
{
    private const string UNREACHABLE = "127.0.0.1:1,abortConnect=false,connectTimeout=200";

    [Test]
    public void Registration_WhenRedisUrlSet_ShouldUseTheRedisLifetimeManagerWithPrefix()
    {
        WithHost(UNREACHABLE, services =>
        {
            services.GetRequiredService<HubLifetimeManager<LiveHub>>().ShouldBeOfType<RedisHubLifetimeManager<LiveHub>>();
            var options = services.GetRequiredService<IOptions<RedisOptions>>().Value.Configuration;
            options.ChannelPrefix.ToString().ShouldBe("scribeworks");
            options.EndPoints.Single().ToString().ShouldBe("127.0.0.1:1");
            services.GetRequiredService<LiveRedis>().SessionEndsChannel.ToString().ShouldBe("scribeworks:device-session-ended");
        });
    }

    [Test]
    public void Registration_WhenRedisUrlNamesAChannelPrefix_ShouldKeepItForTheBackplaneAndSessionEnds()
    {
        WithHost(UNREACHABLE + ",channelPrefix=staging", services =>
        {
            services.GetRequiredService<IOptions<RedisOptions>>().Value.Configuration.ChannelPrefix.ToString().ShouldBe("staging");
            services.GetRequiredService<LiveRedis>().SessionEndsChannel.ToString().ShouldBe("staging:device-session-ended");
        });
    }

    [Test]
    public void Registration_WhenUnset_ShouldStayInMemory()
    {
        WithHost(null, services =>
        {
            services.GetRequiredService<HubLifetimeManager<LiveHub>>().ShouldBeOfType<DefaultHubLifetimeManager<LiveHub>>();
            services.GetRequiredService<LiveRedis>().IsSet.ShouldBeFalse();
        });
    }

    [Test]
    public async Task Startup_WhenRedisCannotBeReached_ShouldStillStartAndAnswer()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            using var factory = TestAppFactory.Create(
                dbPath,
                "admin@example.test",
                new FakeTimeProvider(),
                new Dictionary<string, string?> { [LiveRedis.REDIS_URL_SETTING] = UNREACHABLE },
                configureServices: services => services.AddSingleton(new EventQueueProvider(new ConfigurationBuilder().Build())));
            using var client = factory.CreateClient();

            (await client.GetAsync("/health")).StatusCode.ShouldBe(HttpStatusCode.OK);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    private static void WithHost(string? redisUrl, Action<IServiceProvider> assert)
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            using var factory = TestAppFactory.Create(
                dbPath,
                "admin@example.test",
                new FakeTimeProvider(),
                new Dictionary<string, string?> { [LiveRedis.REDIS_URL_SETTING] = redisUrl },
                configureServices: services => services.AddSingleton(new EventQueueProvider(new ConfigurationBuilder().Build())));
            assert(factory.Services);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }
}
