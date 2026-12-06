using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Live.Access;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Contract L3, device session end: ending a phone's session aborts the hub connections it opened, at once, and a connection
// whose session ended as it opened is aborted too.
[TestFixture(HttpTransportType.WebSockets)]
[TestFixture(HttpTransportType.LongPolling)]
public sealed class SessionEndTests(HttpTransportType transport) : LiveSessionsFixture(transport)
{
    private readonly EndsSessionBeforeCheck _endsBeforeCheck = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.AddSingleton(_endsBeforeCheck);
        services.AddSingleton<IStartupFilter, HubPollNotifyStartupFilter>();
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
        // The person's devices changed, so the kept phone hears that first (contract L1).
        (await keptPhone.NextAsync()).GetProperty("type").GetString().ShouldBe("devicesChanged");
        await ShouldStillReceiveAsync(keptPhone, email);
    }

    [Test]
    public async Task Connect_WhenDeviceSessionEndedJustBefore_ShouldBeAborted()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("ended-as-it-opened@example.test"));
        var exchange = await SignInPhoneAsync(person);
        _endsBeforeCheck.AwaitHubPollsBeforeSessionEnd(1);
        _endsBeforeCheck.Arm(Guid.Parse(SessionIdOf(exchange)));
        await using var phone = UnprobedConnection.Create(Factory, SecretOf(exchange), Transport);

        await phone.StartAsync();

        (await phone.ClosedAsync()).ShouldBeNull("an abort closes without an error; a crash in OnConnectedAsync closes with one");
        _endsBeforeCheck.Ended.ShouldBeTrue();
    }
}
