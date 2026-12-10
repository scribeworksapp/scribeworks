using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Hooks;

// "Yes, it's me" and "Not me" through the guard only: who may call, and which speakers exist. What the call changes is the
// route's own tests' business.
[TestFixture]
public class IsMeRouteTests : VoiceFixture
{
    private async Task<(Guid RecordingId, Guid SpeakerId)> SeededAsync(string externalId)
    {
        var id = await CreateAsync(Client, NewRequest(externalId));
        await SeedSpeakersAsync(id, (1, "Lena", [0]), (2, null, [1]), (3, null, [2]));
        var speakers = (await ReadSpeakersAsync(id)).Speakers;
        return (id, speakers.Single(s => s.Number == 1).Id);
    }

    private static Task<HttpResponseMessage> PostAsync(HttpClient client, Guid recordingId, Guid speakerId, bool isMe)
        => client.PostAsJsonAsync($"/api/recordings/{recordingId}/speakers/{speakerId}/me", new { isMe });

    [Test]
    public async Task IsMe_WhenSignedOut_ShouldBe401()
    {
        var (id, speakerId) = await SeededAsync("isme-signed-out");

        var response = await PostAsync(AnonymousClient, id, speakerId, true);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task IsMe_OnAnotherPersonsRecording_ShouldBe404()
    {
        var (id, speakerId) = await SeededAsync("isme-other");
        using var other = ClientFor(await TestUsers.ApprovedAsync("isme-other@example.test"));

        var response = await PostAsync(other, id, speakerId, true);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task IsMe_ForAnUnknownMergedOrRemovedSpeaker_ShouldBe404()
    {
        var (id, one) = await SeededAsync("isme-gone");
        var two = (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == 2).Id;
        (await PostAsync(Client, id, Guid.NewGuid(), true)).StatusCode.ShouldBe(HttpStatusCode.NotFound);

        (await Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/{two}/merge", new { intoSpeakerId = one })).EnsureSuccessStatusCode();

        (await PostAsync(Client, id, two, true)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await PostAsync(Client, id, two, false)).StatusCode.ShouldBe(HttpStatusCode.NotFound);

        var removedId = (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == 3).Id;
        await SetRemovedAsync(id, 3);

        (await PostAsync(Client, id, removedId, true)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await PostAsync(Client, id, removedId, false)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [TestCase(SpeakersState.Queued)]
    [TestCase(SpeakersState.Running)]
    public async Task IsMe_WhileSpeakersRun_ShouldBe409SpeakersBusy(SpeakersState state)
    {
        var (id, speakerId) = await SeededAsync($"isme-busy-{state}");
        await SetStateAsync(id, state, 10);

        var response = await PostAsync(Client, id, speakerId, true);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("speakers_busy");
    }
}
