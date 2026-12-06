using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Tests.DeviceSessions;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Phones and people connected to /hubs/live over one transport, for the session-end and sweep tests (contract L3). A phone
// connects with its device secret as an Authorization bearer header.
//
// Every test app runs the 60 s session sweep on Clock, so a long Clock.Advance with connections open pays for one sweep round
// (a store read per open connection) per 60 s skipped: a 90-day jump is about 129,600 rounds.
public abstract class LiveSessionsFixture(HttpTransportType transport) : DeviceSignInFixture
{
    protected HttpTransportType Transport => transport;

    protected ILiveEvents LiveEvents => Factory.Services.GetRequiredService<ILiveEvents>();

    protected Task<HubReceiver> ConnectPhoneAsync(string secret)
        => HubReceiver.StartAsync(Factory, new HubReceiverOptions { Bearer = secret, Transport = transport });

    protected Task<HubReceiver> ConnectPersonAsync(string email) => HubReceiver.StartAsync(Factory, email, transport);

    // Proves the connection is still open: an event sent to the person now is the next frame it receives.
    protected async Task ShouldStillReceiveAsync(HubReceiver receiver, string email)
    {
        await LiveEvents.ToPersonAsync(await IdOfAsync(email), new AccountChanged());

        (await receiver.NextAsync()).GetProperty("type").GetString().ShouldBe("accountChanged");
    }

    protected async Task RejectAsync(string email)
        => (await Client.PostAsync($"/api/admin/people/{await IdOfAsync(email)}/reject", null)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

    protected async Task<Guid> IdOfAsync(string email)
    {
        var body = (await Client.GetFromJsonAsync<JsonNode>("/api/admin/people"))!;
        var row = body["people"]!.AsArray().Single(r => r!["email"]!.GetValue<string>() == email)!;
        return Guid.Parse(row["id"]!.GetValue<string>());
    }
}
