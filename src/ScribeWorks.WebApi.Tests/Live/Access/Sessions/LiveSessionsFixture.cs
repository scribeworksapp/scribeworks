using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Tests.DeviceSessions;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Phones and people connected to /hubs/live over one transport, for the session-end and sweep tests (contract L3). A phone
// connects with its device secret as an Authorization bearer header.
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

    protected async Task<Guid> IdOfAsync(string email)
    {
        var body = (await Client.GetFromJsonAsync<JsonNode>("/api/admin/people"))!;
        var row = body["rows"]!.AsArray().Single(r => r!["email"]!.GetValue<string>() == email)!;
        return Guid.Parse(row["id"]!.GetValue<string>());
    }
}
