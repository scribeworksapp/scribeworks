using System.Net;
using Microsoft.AspNetCore.Http.Connections;
using ScribeWorks.WebApi.Tests.DeviceSessions;

namespace ScribeWorks.WebApi.Tests.Live.Journeys;

// A person's devices end to end (contract L1): with their web connection open, a phone signing in or a device session
// ending, from the web or from the phone itself, sends them devicesChanged. Over WebSockets and long polling.
[TestFixture(HttpTransportType.WebSockets)]
[TestFixture(HttpTransportType.LongPolling)]
public sealed class DeviceJourneyTests(HttpTransportType transport) : DeviceSignInFixture
{
    [Test]
    public async Task DeviceExchange_WhenPhoneSignsIn_ShouldSendDevicesChanged()
    {
        var email = await TestUsers.ApprovedAsync("journey-exchange@example.test");
        using var person = ClientFor(email);
        await using var receiver = await HubReceiver.StartAsync(Factory, email, transport);

        await SignInPhoneAsync(person);

        (await receiver.NextAsync()).GetProperty("type").GetString().ShouldBe("devicesChanged");
    }

    [Test]
    public async Task DeviceEnd_WhenEndedFromWeb_ShouldSendDevicesChanged()
    {
        var email = await TestUsers.ApprovedAsync("journey-end-web@example.test");
        using var person = ClientFor(email);
        var exchange = await SignInPhoneAsync(person);
        await using var receiver = await HubReceiver.StartAsync(Factory, email, transport);

        (await person.DeleteAsync($"/api/auth/device-sessions/{SessionIdOf(exchange)}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await receiver.NextAsync()).GetProperty("type").GetString().ShouldBe("devicesChanged");
    }

    [Test]
    public async Task DeviceEnd_WhenPhoneSignsOut_ShouldSendDevicesChanged()
    {
        var email = await TestUsers.ApprovedAsync("journey-end-phone@example.test");
        using var person = ClientFor(email);
        var exchange = await SignInPhoneAsync(person);
        using var phone = PhoneWith(SecretOf(exchange));
        await using var receiver = await HubReceiver.StartAsync(Factory, email, transport);

        (await phone.DeleteAsync("/api/auth/device-sessions/current")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await receiver.NextAsync()).GetProperty("type").GetString().ShouldBe("devicesChanged");
    }
}
