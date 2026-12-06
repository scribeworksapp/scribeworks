using System.Net;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Live.Scale;
using ScribeWorks.WebApi.Tests.Live.Access.Sessions;

namespace ScribeWorks.WebApi.Tests.Live.Scale;

// Two instances of one deployment, as behind a load balancer with sticky sessions: Factory (A) and _b on one database and
// one Redis, under a channel prefix of this fixture's own. A socket stays on B while the event or the session end happens
// on A. The session sweep never runs here (the clock is fake and never advanced), so a closed socket was closed by the
// published end.
//
// SCRIBEWORKS_REDIS_URL makes EventQueueProvider throw until the Redis event queue is built, so both hosts swap in one that
// reads an empty config, which keeps the in-memory queue. Events are sent through ILiveEvents directly.
[RequiresTestRedis]
[TestFixture(HttpTransportType.WebSockets)]
[TestFixture(HttpTransportType.LongPolling)]
public sealed class TwoInstanceTests(HttpTransportType transport) : LiveSessionsFixture(transport)
{
    private readonly string _redisUrl = $"{RequiresTestRedisAttribute.Url},channelPrefix=scribeworks-test-{Guid.NewGuid():N}";

    private WebApplicationFactory<ApiMarker> _b = null!;

    protected override Dictionary<string, string?> ExtraConfig => new() { [LiveRedis.REDIS_URL_SETTING] = _redisUrl };

    protected override Action<IServiceCollection>? ConfigureTestServices
        => services => services.AddSingleton(new EventQueueProvider(new ConfigurationBuilder().Build()));

    [OneTimeSetUp]
    public void StartSecondInstance()
    {
        _b = TestAppFactory.Create(DbPath, ADMIN_EMAIL, Clock, ExtraConfig, configureServices: ConfigureTestServices);
        _ = _b.Services;
    }

    [OneTimeTearDown]
    public void StopSecondInstance() => _b.Dispose();

    [Test]
    public async Task TwoInstances_WhenEventSentOnOne_ShouldReachAPersonConnectedToTheOther()
    {
        var email = await TestUsers.ApprovedAsync("on-the-other@example.test");
        await using var onB = await HubReceiver.StartAsync(_b, email, Transport);

        await LiveEvents.ToPersonAsync(await IdOfAsync(email), new AccountChanged());

        (await onB.NextAsync()).GetProperty("type").GetString().ShouldBe("accountChanged");
    }

    [Test]
    public async Task TwoInstances_WhenDeviceEndedOnOne_ShouldCloseItsSocketOnTheOther()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("phone-on-the-other@example.test"));
        var exchange = await SignInPhoneAsync(person);
        await using var phoneOnB = await HubReceiver.StartAsync(_b, new HubReceiverOptions { Bearer = SecretOf(exchange), Transport = Transport });

        (await person.DeleteAsync($"/api/auth/device-sessions/{SessionIdOf(exchange)}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        await phoneOnB.ClosedAsync();
    }
}
