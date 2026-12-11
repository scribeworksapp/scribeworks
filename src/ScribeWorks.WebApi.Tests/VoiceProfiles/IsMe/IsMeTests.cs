using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.IsMe;

// "Yes, it's me" and "Not me" (V3): what the route changes. Who may call it is IsMeRouteTests' business.
[TestFixture]
public class IsMeTests : IsMeFixture
{
    private Task<HttpResponseMessage> PostAsync(Guid recordingId, Guid speakerId, bool isMe)
        => Client.PostAsJsonAsync($"/api/recordings/{recordingId}/speakers/{speakerId}/me", new { isMe });

    [Test]
    public async Task IsMe_Yes_ShouldNameConfirmAndClearAnotherMatch()
    {
        var id = await SeededAsync("isme-yes");
        var owner = await OwnerNameAsync();
        await Voice.SetVoiceMatchAsync(id, 1, VoiceMatch.Matched, 0.7);
        await Voice.SetVoiceMatchAsync(id, 3, VoiceMatch.Suggested, 0.4);
        (await Client.PatchAsJsonAsync($"/api/recordings/{id}/speakers/{await SpeakerIdAsync(id, 1)}", new { name = owner })).EnsureSuccessStatusCode();
        await Voice.SetVoiceMatchAsync(id, 1, VoiceMatch.Matched, 0.7);

        (await PostAsync(id, await SpeakerIdAsync(id, 2), true)).EnsureSuccessStatusCode();

        var matches = await Voice.ReadSpeakerMatchesAsync(id);
        matches.Single(m => m.Number == 2).ShouldBe(new(2, owner, VoiceMatch.Confirmed, null, null));
        // The earlier match carried the owner's name: it loses both. A suggestion for someone else is not a match and stays.
        matches.Single(m => m.Number == 1).ShouldBe(new(1, null, VoiceMatch.None, null, null));
        matches.Single(m => m.Number == 3).VoiceMatch.ShouldBe(VoiceMatch.Suggested);
    }

    [Test]
    public async Task IsMe_Yes_ShouldMatchTheMatchedRecordingGolden()
    {
        // Made by the phone, so the speakers block has its engine and found labels; the audio gives the recording its audio fields.
        var body = CreateBody("isme-golden");
        body["copiedAt"] = "2026-12-05T08:12:00+07:00";
        body["transcribedAt"] = "2026-12-05T08:10:00+07:00";
        var created = await Client.PostAsJsonAsync("/api/recordings", body);
        created.EnsureSuccessStatusCode();
        var id = Guid.Parse((await JsonOf(created))!["id"]!.GetValue<string>());
        (await PutAudioAsync(Client, id, [1, 2, 3])).EnsureSuccessStatusCode();

        var response = await PostAsync(id, await SpeakerIdAsync(id, 2), true);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var page = (await JsonOf(response))!;
        ContractShape.AssertMatches(page, "speakers/recording-page-speakers-matched.json");
        var rows = page["speakers"]!["rows"]!.AsArray();
        rows.Single(r => r!["number"]!.GetValue<int>() == 2)!["match"]!.GetValue<string>().ShouldBe("matched");
    }

    [Test]
    public async Task IsMe_No_ShouldDeclineAndClearAMatchGivenName()
    {
        var id = await SeededAsync("isme-no-matched");
        await Voice.SetVoiceMatchAsync(id, 1, VoiceMatch.Matched, 0.7);

        (await PostAsync(id, await SpeakerIdAsync(id, 1), false)).EnsureSuccessStatusCode();

        (await Voice.ReadSpeakerMatchesAsync(id)).Single(m => m.Number == 1).ShouldBe(new(1, null, VoiceMatch.Declined, null, null));
    }

    [Test]
    public async Task IsMe_NoOnAHandNamedSpeaker_ShouldKeepTheName()
    {
        var id = await SeededAsync("isme-no-hand");
        await Voice.SetVoiceMatchAsync(id, 1, VoiceMatch.None, 0.2);

        (await PostAsync(id, await SpeakerIdAsync(id, 1), false)).EnsureSuccessStatusCode();

        (await Voice.ReadSpeakerMatchesAsync(id)).Single(m => m.Number == 1).ShouldBe(new(1, "Lena", VoiceMatch.Declined, null, null));
    }

    [Test]
    public async Task IsMe_ShouldRaiseNoSpeakersNamed()
    {
        var id = await SeededAsync("isme-no-events");

        (await PostAsync(id, await SpeakerIdAsync(id, 2), true)).EnsureSuccessStatusCode();
        (await PostAsync(id, await SpeakerIdAsync(id, 2), false)).EnsureSuccessStatusCode();

        Events.All.Where(e => e.RecordingId == id && e.Type == EventTypes.SPEAKERS_NAMED).ShouldBeEmpty();
    }

    [Test]
    public async Task IsMe_WhenUnknownMergedOrRemovedSpeaker_ShouldBe404()
    {
        var id = await SeededAsync("isme-gone");
        var one = await SpeakerIdAsync(id, 1);
        var two = await SpeakerIdAsync(id, 2);
        var three = await SpeakerIdAsync(id, 3);
        (await Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/{two}/merge", new { intoSpeakerId = one })).EnsureSuccessStatusCode();
        await SetRemovedAsync(id, 3);

        (await PostAsync(id, Guid.NewGuid(), true)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await PostAsync(id, two, true)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await PostAsync(id, three, false)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldAllBe(m => m.VoiceMatch == VoiceMatch.None);
    }
}
