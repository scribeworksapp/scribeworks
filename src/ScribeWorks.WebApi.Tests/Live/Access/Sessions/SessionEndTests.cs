using System.Net;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Live.Access;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Contract L3, device session end: ending a phone's session aborts hub connections it opened at once, and connections whose
// session ended as they opened are aborted too. Long polling may surface revocation as a held poll 401 or a clean abort.
[TestFixture(HttpTransportType.WebSockets)]
[TestFixture(HttpTransportType.LongPolling)]
public sealed class SessionEndTests(HttpTransportType transport) : LiveSessionsFixture(transport)
{
    private static readonly TimeSpan HubWait = TimeSpan.FromSeconds(10);

    private readonly EndsSessionBeforeCheck _endsBeforeCheck = new();

    private readonly LiveHubSessionTestFilter _hubFilter = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.AddSingleton(_endsBeforeCheck);
        services.AddSingleton(_hubFilter);
        services.AddSignalR().AddHubOptions<LiveHub>(options => options.AddFilter<LiveHubSessionTestFilter>());
        services.AddSingleton<IHubSessionCheck>(provider =>
            _endsBeforeCheck.Around(new HubSessionCheck(provider.GetRequiredService<IServiceScopeFactory>()), provider));
    };

    [Test]
    public async Task EndDevice_WhenConnected_ShouldCloseItsSocketAtOnce()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("end-device@example.test"));
        var exchange = await SignInPhoneAsync(person);
        await using var phone = await ConnectPhoneAsync(SecretOf(exchange));

        (await person.DeleteAsync($"/api/auth/device-sessions/{SessionIdOf(exchange)}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        await phone.ClosedAsync();
    }

    [Test]
    public async Task SignOutCurrentDevice_WhenConnected_ShouldCloseItsSocket()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("sign-out-device@example.test"));
        var exchange = await SignInPhoneAsync(person);
        await using var phone = await ConnectPhoneAsync(SecretOf(exchange));
        using var phoneApi = PhoneWith(SecretOf(exchange));

        (await phoneApi.DeleteAsync("/api/auth/device-sessions/current")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        await phone.ClosedAsync();
    }

    [Test]
    public async Task EndDevice_WhenAnotherDeviceConnected_ShouldLeaveItOpen()
    {
        var email = await TestUsers.ApprovedAsync("two-devices@example.test");
        using var person = ClientFor(email);
        var ended = await SignInPhoneAsync(person, "Pixel 9");
        var kept = await SignInPhoneAsync(person, "iPhone 17");
        await using var endedPhone = await ConnectPhoneAsync(SecretOf(ended));
        await using var keptPhone = await ConnectPhoneAsync(SecretOf(kept));

        (await person.DeleteAsync($"/api/auth/device-sessions/{SessionIdOf(ended)}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        await endedPhone.ClosedAsync();
        (await keptPhone.NextAsync()).GetProperty("type").GetString().ShouldBe("devicesChanged");
        await ShouldStillReceiveAsync(keptPhone, email);
    }

    [Test]
    public async Task Connect_WhenDeviceSessionEndedJustBeforeOnWebSockets_ShouldCloseCleanly()
    {
        if (Transport != HttpTransportType.WebSockets)
        {
            Assert.Ignore("WebSockets-only session-end abort shape.");
        }
        await RunCleanAbortAsync("ended-ws@example.test");
    }

    [Test]
    public async Task Connect_WhenDeviceSessionEndedJustBeforeOnLongPollingCleanAbort_ShouldCloseCleanly()
    {
        if (Transport != HttpTransportType.LongPolling)
        {
            Assert.Ignore("LongPolling clean-abort shape.");
        }
        await RunCleanAbortAsync("ended-lp-clean@example.test");
    }

    private async Task RunCleanAbortAsync(string email)
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync(email));
        var exchange = await SignInPhoneAsync(person);
        _hubFilter.Reset();
        _endsBeforeCheck.Arm(Guid.Parse(SessionIdOf(exchange)));
        await using var phone = UnprobedConnection.Create(Factory, SecretOf(exchange), Transport);

        await phone.StartAsync();

        (await phone.ClosedAsync()).ShouldBeNull("a server abort closes without a client error");
        _endsBeforeCheck.Ended.ShouldBeTrue();
        var connectionId = await _hubFilter.WaitForConnectionIdAsync(HubWait);
        await AssertServerAbortedWithoutThrowAsync(connectionId);
    }

    private async Task AssertServerAbortedWithoutThrowAsync(string connectionId)
    {
        var outcome = await _hubFilter.WaitForObservationAsync(connectionId, HubWait);
        outcome.OnConnectedThrew.ShouldBeFalse("LiveHub.OnConnectedAsync must abort, not throw");
        (outcome.ServerAborted || outcome.Disconnected).ShouldBeTrue("the server must abort or disconnect the connection");
    }
}
