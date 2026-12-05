using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Events;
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
    public async Task Create_WhenAudioDoesNotFollow_ShouldRaiseTranscriptReadyAndUploaded()
    {
        var id = await CreateAsync(Client, NewRequest("events-no-audio") with { AudioFollows = false });

        var transcript = await _outlet.NextAsync();
        transcript.Type.ShouldBe(EventTypes.TRANSCRIPT_READY);
        transcript.RecordingId.ShouldBe(id);
        transcript.OccurredAt.ShouldBe(Clock.GetUtcNow());
        transcript.ActorId.ShouldBeNull();
        transcript.Data.ShouldBeEmpty();
        var uploaded = await _outlet.NextAsync();
        uploaded.Type.ShouldBe(EventTypes.RECORDING_UPLOADED);
        uploaded.RecordingId.ShouldBe(id);
        uploaded.OwnerId.ShouldBe(transcript.OwnerId);
        uploaded.Id.ShouldNotBe(transcript.Id);
    }

    [Test]
    public async Task Create_WhenAudioFollows_ShouldRaiseOnlyTranscriptReady()
    {
        var id = await CreateAsync(Client, NewRequest("events-audio-follows") with { AudioFollows = true });
        var marker = await CreateAsync(Client, NewRequest("events-audio-follows-marker") with { AudioFollows = true });

        var first = await _outlet.NextAsync();
        var second = await _outlet.NextAsync();

        (first.Type, first.RecordingId).ShouldBe((EventTypes.TRANSCRIPT_READY, id));
        (second.Type, second.RecordingId).ShouldBe((EventTypes.TRANSCRIPT_READY, marker));
    }

    [Test]
    public async Task PutAudio_WhenFirstAudio_ShouldRaiseUploaded()
    {
        var id = await CreateAsync(Client, NewRequest("events-first-audio") with { AudioFollows = true });
        await NextShouldBeAsync(EventTypes.TRANSCRIPT_READY, id);

        (await PutAudioAsync(Client, id, [1, 2, 3])).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        await NextShouldBeAsync(EventTypes.RECORDING_UPLOADED, id);
    }

    [Test]
    public async Task PutAudio_WhenAudioIsReplaced_ShouldRaiseNothing()
    {
        var id = await CreateAsync(Client, NewRequest("events-replace-audio") with { AudioFollows = true });
        await PutAudioAsync(Client, id, [1, 2, 3]);
        await NextShouldBeAsync(EventTypes.TRANSCRIPT_READY, id);
        await NextShouldBeAsync(EventTypes.RECORDING_UPLOADED, id);

        (await PutAudioAsync(Client, id, [4, 5, 6])).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var marker = await CreateAsync(Client, NewRequest("events-replace-audio-marker") with { AudioFollows = true });

        await NextShouldBeAsync(EventTypes.TRANSCRIPT_READY, marker);
    }

    [Test]
    public async Task Create_WhenRepeated_ShouldRaiseNothing()
    {
        var id = await CreateAsync(Client, NewRequest("events-repeat") with { AudioFollows = true });
        await NextShouldBeAsync(EventTypes.TRANSCRIPT_READY, id);

        var repeat = await Client.PostAsJsonAsync("/api/recordings", NewRequest("events-repeat"));
        var marker = await CreateAsync(Client, NewRequest("events-repeat-marker") with { AudioFollows = true });

        repeat.StatusCode.ShouldBe(HttpStatusCode.OK);
        await NextShouldBeAsync(EventTypes.TRANSCRIPT_READY, marker);
    }

    [Test]
    public async Task Delete_WhenMine_ShouldRaiseDeletedWithTheActor()
    {
        using var other = ClientFor(await TestUsers.ApprovedAsync("events-delete@example.test"));
        var id = await CreateAsync(other, NewRequest("events-delete") with { AudioFollows = true });
        var created = await NextShouldBeAsync(EventTypes.TRANSCRIPT_READY, id);

        (await other.DeleteAsync($"/api/recordings/{id}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var deleted = await NextShouldBeAsync(EventTypes.RECORDING_DELETED, id);
        deleted.OwnerId.ShouldBe(created.OwnerId);
        deleted.ActorId.ShouldBe(created.OwnerId);
    }

    private async Task<RecordingEvent> NextShouldBeAsync(string type, Guid recordingId)
    {
        var e = await _outlet.NextAsync();
        e.Type.ShouldBe(type);
        e.RecordingId.ShouldBe(recordingId);
        return e;
    }
}
