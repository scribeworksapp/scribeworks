using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Live.Access;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Contract L3, device session end: ending a phone's session aborts the hub connections it opened, at once, and a connection
// whose session ended as it opened is aborted too. Prompt disconnect is the contract; long polling may surface that as a clean
// close or as a later poll refused with session_ended.
[TestFixture(HttpTransportType.WebSockets)]
[TestFixture(HttpTransportType.LongPolling)]
public sealed class SessionEndTests(HttpTransportType transport) : LiveSessionsFixture(transport)
{
    private readonly EndsSessionBeforeCheck _endsBeforeCheck = new();

    private readonly LongPollingSessionEndSynchronizer _longPollingRace = new();

    private readonly OnConnectedOutcomeFilter _onConnectedOutcome = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.AddSingleton(_endsBeforeCheck);
        services.AddSingleton(_longPollingRace);
        services.AddSingleton(_onConnectedOutcome);
        services.AddSingleton<IStartupFilter, LongPollingSessionEndStartupFilter>();
        services.AddSingleton<OnConnectedOutcomeFilter>(_onConnectedOutcome);
        services.Configure<HubOptions<LiveHub>>(options => options.AddFilter<OnConnectedOutcomeFilter>());
        services.AddSingleton<IHubSessionCheck>(provider =>
            _endsBeforeCheck.Around(new HubSessionCheck(provider.GetRequiredService<IServiceScopeFactory>()), provider, _longPollingRace));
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
        // The person's devices changed, so the kept phone hears that first (contract L1).
        (await keptPhone.NextAsync()).GetProperty("type").GetString().ShouldBe("devicesChanged");
        await ShouldStillReceiveAsync(keptPhone, email);
    }

    [Test]
    public async Task Connect_WhenDeviceSessionEndedJustBefore_ShouldBeAborted()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("ended-as-it-opened@example.test"));
        var exchange = await SignInPhoneAsync(person);
        _onConnectedOutcome.Reset();
        _endsBeforeCheck.Arm(Guid.Parse(SessionIdOf(exchange)));
        HubHttpCapture? capture = null;
        if (Transport == HttpTransportType.LongPolling)
        {
            _endsBeforeCheck.ArmLongPollingRace(_longPollingRace);
            capture = new HubHttpCapture();
        }
        await using var phone = UnprobedConnection.Create(Factory, SecretOf(exchange), Transport, capture);

        await phone.StartAsync();

        var closeError = await phone.ClosedAsync();
        _endsBeforeCheck.Ended.ShouldBeTrue();
        AssertOnConnectedAbortedWithoutThrow();

        if (Transport == HttpTransportType.LongPolling)
        {
            await AssertLongPollingDisconnectAsync(closeError, capture!);
        }
        else
        {
            closeError.ShouldBeNull("an abort closes without an error; a crash in OnConnectedAsync closes with one");
        }
    }

    private void AssertOnConnectedAbortedWithoutThrow()
    {
        _onConnectedOutcome.Exception.ShouldBeNull("OnConnectedAsync must abort the connection, not throw");
    }

    private static async Task AssertLongPollingDisconnectAsync(Exception? closeError, HubHttpCapture capture)
    {
        if (closeError is null)
        {
            return;
        }
        capture.UnauthorizedHubPoll.ShouldNotBeNull("a non-clean close must be a captured poll 401, not only a client error");
        capture.UnauthorizedHubPoll.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await HubHttpCapture.ErrorOf(capture.UnauthorizedHubPoll)).ShouldBe(DeviceBearerHandler.SESSION_ENDED);
    }
}