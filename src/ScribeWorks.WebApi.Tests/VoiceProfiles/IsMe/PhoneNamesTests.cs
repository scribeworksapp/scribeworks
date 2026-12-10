using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.IsMe;

// D29 on a phone replace: the phone's name beats a name a match gave, never a name the person gave on the server, and a
// Confirmed or Declined match carries over. The create golden names speaker 1 "Lena Fischer" and speaker 3 "Mara Okafor".
[TestFixture]
public class PhoneNamesTests : VoicePhoneSpeakersFixture
{
    // The create golden's turns and lines again, so every speaker carries over, with the phone's names as given.
    private static JsonNode PutWithNames(params (int Number, string Name)[] names)
    {
        var body = Golden.Load(CreateGolden);
        var put = new JsonObject
        {
            ["phoneName"] = "Pixel 9",
            ["speakers"] = body["speakers"]!.DeepClone(),
            ["segments"] = new JsonArray(body["segments"]!.AsArray().Select(s => (JsonNode?)s!["speaker"]!.GetValue<int>()).ToArray()),
        };
        put["speakers"]!["names"] = new JsonArray(names.Select(n => (JsonNode?)new JsonObject { ["number"] = n.Number, ["name"] = n.Name }).ToArray());
        return put;
    }

    private async Task<Guid> MatchedAsync(string externalId, VoiceMatch match)
    {
        var id = await CreateWithPhoneSpeakersAsync(externalId);
        await Voice.SetVoiceMatchAsync(id, 1, match, 0.7);
        return id;
    }

    [Test]
    public async Task Replace_WhenPhoneRenamesAMatchedSpeaker_ShouldTakeThePhonesNameAndClearTheMatch()
    {
        var id = await MatchedAsync("phone-names-matched", VoiceMatch.Matched);

        (await PutPhoneSpeakersAsync(id, PutWithNames((1, "Rob")))).EnsureSuccessStatusCode();

        (await Voice.ReadSpeakerMatchesAsync(id)).Single(m => m.Number == 1).ShouldBe(new(1, "Rob", VoiceMatch.None, null, null));
    }

    [Test]
    public async Task Replace_WhenPhoneRenamesAHandNamedSpeaker_ShouldKeepTheServerName()
    {
        var id = await CreateWithPhoneSpeakersAsync("phone-names-hand");
        var speakerId = (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == 1).Id;
        (await Client.PatchAsJsonAsync($"/api/recordings/{id}/speakers/{speakerId}", new { name = "Robert Lee" })).EnsureSuccessStatusCode();

        (await PutPhoneSpeakersAsync(id, PutWithNames((1, "Rob")))).EnsureSuccessStatusCode();

        (await Voice.ReadSpeakerMatchesAsync(id)).Single(m => m.Number == 1).ShouldBe(new(1, "Robert Lee", VoiceMatch.None, null, null));
    }

    [Test]
    public async Task Replace_WhenPhoneGivesTheMatchedNameToAnotherNumber_ShouldClearTheMatch()
    {
        var id = await MatchedAsync("phone-names-moved", VoiceMatch.Matched);

        (await PutPhoneSpeakersAsync(id, PutWithNames((2, "Lena Fischer")))).EnsureSuccessStatusCode();

        var matches = await Voice.ReadSpeakerMatchesAsync(id);
        matches.Single(m => m.Number == 1).ShouldBe(new(1, null, VoiceMatch.None, null, null));
        matches.Single(m => m.Number == 2).Name.ShouldBe("Lena Fischer");
    }

    [TestCase(VoiceMatch.Confirmed)]
    [TestCase(VoiceMatch.Declined)]
    public async Task Replace_ShouldKeepConfirmedAndDeclined(VoiceMatch match)
    {
        var id = await MatchedAsync($"phone-names-keep-{match}", match);

        (await PutPhoneSpeakersAsync(id, PutWithNames((2, "Mara Okafor")))).EnsureSuccessStatusCode();

        (await Voice.ReadSpeakerMatchesAsync(id)).Single(m => m.Number == 1).VoiceMatch.ShouldBe(match);
    }

    [Test]
    public async Task Replace_WhenPhoneGivesAConfirmedNameToAnotherNumber_ShouldKeepTheConfirmedMatch()
    {
        var id = await MatchedAsync("phone-names-confirmed-moved", VoiceMatch.Confirmed);

        (await PutPhoneSpeakersAsync(id, PutWithNames((2, "Lena Fischer")))).EnsureSuccessStatusCode();

        var first = (await Voice.ReadSpeakerMatchesAsync(id)).Single(m => m.Number == 1);
        first.VoiceMatch.ShouldBe(VoiceMatch.Confirmed);
        first.VoiceScore.ShouldBe(0.7);
    }
}
