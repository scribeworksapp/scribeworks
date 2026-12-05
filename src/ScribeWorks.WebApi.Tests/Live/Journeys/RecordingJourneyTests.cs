using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Http.Connections;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Live.Journeys;

// Recording changes end to end (contract L1): a person's /hubs/live connection is open first, then the change goes through
// the public API, and the event arrives over the transport, whether it came through the bus's LiveOutlet or straight from
// the rename. Over WebSockets, and long polling as the transport furthest from it.
[TestFixture(HttpTransportType.WebSockets)]
[TestFixture(HttpTransportType.LongPolling)]
public sealed class RecordingJourneyTests(HttpTransportType transport) : RecordingsFixture
{
    [Test]
    public async Task Upload_WhenTranscriptPosted_ShouldSendRecordingChangedToOwner()
    {
        var email = await TestUsers.ApprovedAsync("journey-transcript@example.test");
        using var person = ClientFor(email);
        await using var receiver = await HubReceiver.StartAsync(Factory, email, transport);

        var id = await CreateAsync(person, NewRequest("journey-transcript") with { AudioFollows = true });

        EventOf(await receiver.NextAsync()).ShouldBe(("recordingChanged", id));
    }

    [Test]
    public async Task Upload_WhenAudioArrives_ShouldSendRecordingChanged()
    {
        var email = await TestUsers.ApprovedAsync("journey-audio@example.test");
        using var person = ClientFor(email);
        await using var receiver = await HubReceiver.StartAsync(Factory, email, transport);
        var id = await CreateAsync(person, NewRequest("journey-audio") with { AudioFollows = true });
        EventOf(await receiver.NextAsync()).ShouldBe(("recordingChanged", id));

        (await PutAudioAsync(person, id, [1, 2, 3])).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        EventOf(await receiver.NextAsync()).ShouldBe(("recordingChanged", id));
    }

    [Test]
    public async Task Delete_WhenMine_ShouldSendRecordingDeleted()
    {
        var email = await TestUsers.ApprovedAsync("journey-delete@example.test");
        using var person = ClientFor(email);
        await using var receiver = await HubReceiver.StartAsync(Factory, email, transport);
        var id = await CreateAsync(person, NewRequest("journey-delete") with { AudioFollows = true });
        EventOf(await receiver.NextAsync()).ShouldBe(("recordingChanged", id));

        (await person.DeleteAsync($"/api/recordings/{id}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        EventOf(await receiver.NextAsync()).ShouldBe(("recordingDeleted", id));
    }

    [Test]
    public async Task Rename_WhenMine_ShouldSendRecordingChanged()
    {
        var email = await TestUsers.ApprovedAsync("journey-rename@example.test");
        using var person = ClientFor(email);
        await using var receiver = await HubReceiver.StartAsync(Factory, email, transport);
        var id = await CreateAsync(person, NewRequest("journey-rename") with { AudioFollows = true });
        EventOf(await receiver.NextAsync()).ShouldBe(("recordingChanged", id));

        (await person.PatchAsJsonAsync($"/api/recordings/{id}", new RenameRecordingRequest("Roadmap kickoff"))).StatusCode.ShouldBe(HttpStatusCode.OK);

        EventOf(await receiver.NextAsync()).ShouldBe(("recordingChanged", id));
    }

    // The other person's upload raises transcript.ready and recording.uploaded on the bus before my marker upload does, and
    // the dispatcher hands them on in order, so my marker arriving first proves theirs reached me nothing.
    [Test]
    public async Task Upload_WhenAnotherPersons_ShouldSendMeNothing()
    {
        var email = await TestUsers.ApprovedAsync("journey-me@example.test");
        using var me = ClientFor(email);
        using var other = ClientFor(await TestUsers.ApprovedAsync("journey-other@example.test"));
        await using var receiver = await HubReceiver.StartAsync(Factory, email, transport);

        await CreateAsync(other, NewRequest("journey-others") with { AudioFollows = false });
        var marker = await CreateAsync(me, NewRequest("journey-marker") with { AudioFollows = true });

        EventOf(await receiver.NextAsync()).ShouldBe(("recordingChanged", marker));
    }

    // Nothing stores the webhook opt-out yet; whatever stores it later, live updates must not read it.
    [Test]
    public async Task LiveOutlet_WhenSendToWebhooksFalse_ShouldStillSend()
    {
        var email = await TestUsers.ApprovedAsync("journey-opt-out@example.test");
        using var person = ClientFor(email);
        await using var receiver = await HubReceiver.StartAsync(Factory, email, transport);

        var id = await CreateAsync(person, NewRequest("journey-opt-out") with { AudioFollows = true, SendToWebhooks = false });

        EventOf(await receiver.NextAsync()).ShouldBe(("recordingChanged", id));
    }

    // A recording event frame's type and recording id.
    private static (string? Type, Guid RecordingId) EventOf(JsonElement frame)
        => (frame.GetProperty("type").GetString(), frame.GetProperty("recordingId").GetGuid());
}
