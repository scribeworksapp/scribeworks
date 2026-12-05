using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Live;

namespace ScribeWorks.WebApi.Tests.Live;

// /hubs/live (contracts L0 and L1) over each of its three transports: who may connect, and which group's events reach
// whom. Events are sent through ILiveEvents, as the app's producers send them.
[TestFixture(HttpTransportType.WebSockets)]
[TestFixture(HttpTransportType.ServerSentEvents)]
[TestFixture(HttpTransportType.LongPolling)]
public sealed class LiveHubTests(HttpTransportType transport) : ApiTestFixture
{
    private const string PEOPLE = "/api/admin/people";

    private ILiveEvents LiveEvents => Factory.Services.GetRequiredService<ILiveEvents>();

    [Test]
    public async Task Connect_WhenSignedOut_ShouldBeRefusedWith401()
    {
        var refused = await Should.ThrowAsync<HttpRequestException>(() => HubReceiver.StartAsync(Factory, null, transport));

        refused.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Connect_WhenApprovedPerson_ShouldReceiveTheirOwnEvent()
    {
        var email = await TestUsers.ApprovedAsync("approved-live@example.test");
        await using var receiver = await HubReceiver.StartAsync(Factory, email, transport);
        var recordingId = Guid.NewGuid();

        await LiveEvents.ToPersonAsync(await IdOfAsync(email), new RecordingChanged(recordingId));

        FrameOf(await receiver.NextAsync()).ShouldBe(new JsonObject { ["type"] = "recordingChanged", ["recordingId"] = recordingId.ToString("D") }.ToJsonString());
    }

    [Test]
    public async Task ToPerson_WhenAnotherPerson_ShouldReceiveNothing()
    {
        var a = await TestUsers.ApprovedAsync("person-a@example.test");
        var b = await TestUsers.ApprovedAsync("person-b@example.test");
        await using var receiverA = await HubReceiver.StartAsync(Factory, a, transport);
        var marker = Guid.NewGuid();

        await LiveEvents.ToPersonAsync(await IdOfAsync(b), new RecordingChanged(Guid.NewGuid()));
        await LiveEvents.ToPersonAsync(await IdOfAsync(a), new RecordingChanged(marker));

        FrameOf(await receiverA.NextAsync()).ShouldBe(new JsonObject { ["type"] = "recordingChanged", ["recordingId"] = marker.ToString("D") }.ToJsonString());
    }

    [Test]
    public async Task ToAdmins_WhenAdmin_ShouldReceive()
    {
        await using var receiver = await HubReceiver.StartAsync(Factory, await TestUsers.AdminAsync(), transport);

        await LiveEvents.ToAdminsAsync(new PeopleChanged());

        FrameOf(await receiver.NextAsync()).ShouldBe(new JsonObject { ["type"] = "peopleChanged" }.ToJsonString());
    }

    [Test]
    public async Task ToAdmins_WhenNotAdmin_ShouldReceiveNothing()
    {
        var email = await TestUsers.ApprovedAsync("not-admin-live@example.test");
        await using var receiver = await HubReceiver.StartAsync(Factory, email, transport);

        await LiveEvents.ToAdminsAsync(new PeopleChanged());
        await LiveEvents.ToPersonAsync(await IdOfAsync(email), new AccountChanged());

        FrameOf(await receiver.NextAsync()).ShouldBe(new JsonObject { ["type"] = "accountChanged" }.ToJsonString());
    }

    [Test]
    public async Task Connect_WhenPendingPerson_ShouldConnectAndReceiveTheirEvent()
    {
        var email = await TestUsers.PendingAsync("pending-live@example.test");
        await using var receiver = await HubReceiver.StartAsync(Factory, email, transport);

        await LiveEvents.ToPersonAsync(await IdOfAsync(email), new AccountChanged());

        FrameOf(await receiver.NextAsync()).ShouldBe(new JsonObject { ["type"] = "accountChanged" }.ToJsonString());
    }

    [Test]
    public async Task Connect_WhenRejectedPerson_ShouldBe403()
    {
        var email = await TestUsers.RejectedAsync("rejected-live@example.test");

        var refused = await Should.ThrowAsync<HttpRequestException>(() => HubReceiver.StartAsync(Factory, email, transport));

        refused.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        using var client = ClientFor(email);
        var negotiate = await client.PostAsync(LiveHub.PATH + "/negotiate?negotiateVersion=1", null);
        negotiate.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await negotiate.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("rejected");
    }

    // The frame as compact JSON, to compare with the expected object's ToJsonString.
    private static string FrameOf(JsonElement frame) => JsonNode.Parse(frame.GetRawText())!.ToJsonString();

    private async Task<Guid> IdOfAsync(string email)
    {
        var body = (await Client.GetFromJsonAsync<JsonNode>(PEOPLE))!;
        var row = body["people"]!.AsArray().Single(r => r!["email"]!.GetValue<string>() == email)!;
        return Guid.Parse(row["id"]!.GetValue<string>());
    }
}
