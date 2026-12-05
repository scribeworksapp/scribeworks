using System.Net;
using Microsoft.AspNetCore.Http.Connections;
using ScribeWorks.WebApi.Features.Live.Access;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Contract L3, the sweep: every 60 s on the clock, each open connection is re-checked, and the ones whose person is now
// rejected, or whose device session is no longer live, are aborted. Nothing else on the connection notices either change:
// a rejected person's open connection is never re-authorized, and an expired session is only ended when it is next used.
[TestFixture(HttpTransportType.WebSockets)]
[TestFixture(HttpTransportType.LongPolling)]
public sealed class SweepTests(HttpTransportType transport) : LiveSessionsFixture(transport)
{
    [Test]
    public async Task Sweep_WhenPersonRejected_ShouldCloseTheirSocketOnTheNextTick()
    {
        var email = await TestUsers.ApprovedAsync("rejected-later@example.test");
        await using var receiver = await ConnectPersonAsync(email);
        await RejectAsync(email);

        Clock.Advance(HubSessionSweep.PERIOD);

        await Should.NotThrowAsync(receiver.ClosedAsync);
    }

    // Over WebSockets, the 90-day clock jump this needs also closes the connection without the sweep (SignalR's own
    // TimeProvider-driven checks see it); over long polling only the sweep closes it, so that variant is the proof.
    [Test]
    public async Task Sweep_WhenDeviceSessionExpired_ShouldCloseItsSocket()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("expiring-phone@example.test"));
        var exchange = await SignInPhoneAsync(person);
        await using var phone = await ConnectPhoneAsync(SecretOf(exchange));

        Clock.Advance(ScribeWorks.WebApi.Features.DeviceSessions.DeviceSessions.LIFETIME + HubSessionSweep.PERIOD);

        await Should.NotThrowAsync(phone.ClosedAsync);
    }

    // The sweep checks connections in the order they opened, so once the last-opened one (a person rejected in the meantime)
    // has closed, the earlier ones have been checked and left open.
    [Test]
    public async Task Sweep_WhenNothingChanged_ShouldLeaveSocketsOpen()
    {
        var web = await TestUsers.ApprovedAsync("unchanged-web@example.test");
        var phoneOwner = await TestUsers.ApprovedAsync("unchanged-phone@example.test");
        var rejected = await TestUsers.ApprovedAsync("rejected-marker@example.test");
        using var phoneOwnerClient = ClientFor(phoneOwner);
        await using var webReceiver = await ConnectPersonAsync(web);
        await using var phone = await ConnectPhoneAsync(SecretOf(await SignInPhoneAsync(phoneOwnerClient)));
        await using var marker = await ConnectPersonAsync(rejected);
        await RejectAsync(rejected);

        Clock.Advance(HubSessionSweep.PERIOD);

        await Should.NotThrowAsync(marker.ClosedAsync);
        await ShouldStillReceiveAsync(webReceiver, web);
        await ShouldStillReceiveAsync(phone, phoneOwner);
    }

    private async Task RejectAsync(string email)
        => (await Client.PostAsync($"/api/admin/people/{await IdOfAsync(email)}/reject", null)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
}
