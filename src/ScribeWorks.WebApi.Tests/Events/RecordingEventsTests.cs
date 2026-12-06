using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Live;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Events;

// The events uploading and deleting a recording raise (contract H1), read back through an outlet on the real bus. To show
// that something raised nothing, each such test then does something that raises a known event and expects that one next.
[TestFixture]
public class RecordingEventsTests : RecordingsFixture
{
    private readonly CapturingOutlet _outlet = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services => services.AddSingleton<IEventOutlet>(_outlet);

    [SetUp]
    public void ClearCaptured() => _outlet.Clear();

    [Test]
    public async Task Create_WhenNew_ShouldRaiseTranscriptReadyAndUploaded()
    {
        var id = await CreateAsync(Client, NewRequest("events-no-audio"));

        var transcript = await _outlet.NextForAsync(id);
        transcript.Type.ShouldBe(EventTypes.TRANSCRIPT_READY);
        transcript.RecordingId.ShouldBe(id);
        transcript.OccurredAt.ShouldBe(Clock.GetUtcNow());
        transcript.ActorId.ShouldBeNull();
        transcript.Data.ShouldBeEmpty();
        var uploaded = await _outlet.NextForAsync(id);
        uploaded.Type.ShouldBe(EventTypes.RECORDING_UPLOADED);
        uploaded.RecordingId.ShouldBe(id);
        uploaded.OwnerId.ShouldBe(transcript.OwnerId);
        uploaded.Id.ShouldNotBe(transcript.Id);
    }

    // Joel's D12 answer: uploading always raises both, so the old audioFollows field is gone. A phone that still sends it is
    // ignored (unknown JSON is dropped), and the recording is handled the same way.
    [Test]
    public async Task Create_WhenAudioFollowsWasSent_ShouldStillRaiseBoth()
    {
        var body = JsonSerializer.SerializeToNode(NewRequest("events-audio-follows"))!.AsObject();
        body["audioFollows"] = true;

        var response = await Client.PostAsJsonAsync("/api/recordings", body);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var id = (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
        await NextShouldBeAsync(EventTypes.TRANSCRIPT_READY, id);
        await NextShouldBeAsync(EventTypes.RECORDING_UPLOADED, id);
    }

    [Test]
    public async Task PutAudio_WhenFirstAudio_ShouldTellTheOwnerLiveAndRaiseNothing()
    {
        var email = await TestUsers.ApprovedAsync("events-first-audio@example.test");
        using var person = ClientFor(email);
        await using var receiver = await HubReceiver.StartAsync(Factory, email, HttpTransportType.WebSockets);
        var id = await CreateAsync(person, NewRequest("events-first-audio"));
        await NextShouldBeAsync(EventTypes.TRANSCRIPT_READY, id);
        await NextShouldBeAsync(EventTypes.RECORDING_UPLOADED, id);
        (await receiver.NextAsync()).GetProperty("type").GetString().ShouldBe("recordingChanged");

        (await PutAudioAsync(person, id, [1, 2, 3])).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var live = await receiver.NextAsync();
        var marker = await CreateAsync(person, NewRequest("events-first-audio-marker"));

        (live.GetProperty("type").GetString(), live.GetProperty("recordingId").GetGuid()).ShouldBe(("recordingChanged", id));
        await NextShouldBeAsync(EventTypes.TRANSCRIPT_READY, marker);
        await NextShouldBeAsync(EventTypes.RECORDING_UPLOADED, marker); // read the marker's second event too, so it can't land in the next test
    }

    [Test]
    public async Task PutAudio_WhenAudioIsReplaced_ShouldRaiseNothing()
    {
        var id = await CreateAsync(Client, NewRequest("events-replace-audio"));
        await PutAudioAsync(Client, id, [1, 2, 3]);
        await NextShouldBeAsync(EventTypes.TRANSCRIPT_READY, id);
        await NextShouldBeAsync(EventTypes.RECORDING_UPLOADED, id);

        (await PutAudioAsync(Client, id, [4, 5, 6])).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var marker = await CreateAsync(Client, NewRequest("events-replace-audio-marker"));

        await NextShouldBeAsync(EventTypes.TRANSCRIPT_READY, marker);
        await NextShouldBeAsync(EventTypes.RECORDING_UPLOADED, marker); // read the marker's second event too, so it can't land in the next test
    }

    [Test]
    public async Task Create_WhenRepeated_ShouldRaiseNothing()
    {
        var id = await CreateAsync(Client, NewRequest("events-repeat"));
        await NextShouldBeAsync(EventTypes.TRANSCRIPT_READY, id);
        await NextShouldBeAsync(EventTypes.RECORDING_UPLOADED, id);

        var repeat = await Client.PostAsJsonAsync("/api/recordings", NewRequest("events-repeat"));
        var marker = await CreateAsync(Client, NewRequest("events-repeat-marker"));

        repeat.StatusCode.ShouldBe(HttpStatusCode.OK);
        await NextShouldBeAsync(EventTypes.TRANSCRIPT_READY, marker);
        await NextShouldBeAsync(EventTypes.RECORDING_UPLOADED, marker); // read the marker's second event too, so it can't land in the next test
    }

    [Test]
    public async Task Delete_WhenMine_ShouldRaiseDeletedWithTheActor()
    {
        using var other = ClientFor(await TestUsers.ApprovedAsync("events-delete@example.test"));
        var id = await CreateAsync(other, NewRequest("events-delete"));
        var created = await NextShouldBeAsync(EventTypes.TRANSCRIPT_READY, id);
        await NextShouldBeAsync(EventTypes.RECORDING_UPLOADED, id);

        (await other.DeleteAsync($"/api/recordings/{id}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var deleted = await NextShouldBeAsync(EventTypes.RECORDING_DELETED, id);
        deleted.OwnerId.ShouldBe(created.OwnerId);
        deleted.ActorId.ShouldBe(created.OwnerId);
    }

    private async Task<RecordingEvent> NextShouldBeAsync(string type, Guid recordingId)
    {
        var e = await _outlet.NextForAsync(recordingId);
        e.Type.ShouldBe(type);
        e.RecordingId.ShouldBe(recordingId);
        return e;
    }
}
