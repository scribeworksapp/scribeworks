using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Speakers.Phone;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Journey.Engine;

// What the fakes can't show: SCR-1027's server side on the real engine, through HTTP, with VoiceKit for reads. one-voice.mp3 is
// reader A only (0 to 9 s, then 9.4 to 18.4 s); two-voices.mp3 is A, B, A, B at 0, 9.4, 18.8 and 28.2 s, nine seconds each.
// Runs in CI, where SCRIBEWORKS_REQUIRE_ENGINE=1 makes a missing engine a failure.
[TestFixture]
public class VoiceEngineJourneyTests : VoiceEngineFixture
{
    private static readonly (int Start, int End)[] TwoVoicesTurns = [(0, 9000), (9400, 18_400), (18_800, 27_800), (28_200, 37_200)];

    [Test, CancelAfter(300_000)]
    public async Task Enrol_FromOneVoice_ShouldMakeAProfileAndTestStrongOrOk()
    {
        const string email = "engine-enrol@example.test";
        var person = await PersonAsync(email);
        var consent = await ConsentAsync(person, "Reader A");

        var first = await PostPartAsync(person, consent, 1, await WavOfAsync("one-voice.mp3", 0, 9500));
        var second = await PostPartAsync(person, consent, 2, await WavOfAsync("one-voice.mp3", 9500, 9500));
        var third = await PostPartAsync(person, consent, 3, await WavOfAsync("one-voice.mp3", 0, 19_000));

        foreach (var part in new[] { first, second, third })
        {
            part["accepted"]!.GetValue<bool>().ShouldBeTrue($"a part was refused: {part}");
        }

        third["ready"]!.GetValue<bool>().ShouldBeTrue($"the third part left the profile not ready: {third}");
        using var created = await person.PostAsJsonAsync(ROOT, new { consentId = consent });
        (await JsonBodyAsync(created))["state"]!.GetValue<string>().ShouldBe("ready");
        var profile = (await Voice.ReadVoiceAsync(email)).Profile;
        profile.ShouldNotBeNull();
        profile.ModelSha.ShouldBe(SpeakerModels.EMBEDDING_SHA);

        using var test = await person.PostAsync($"{ROOT}/test", Body(await WavOfAsync("one-voice.mp3", 0, 9500), "audio/wav"));
        (await JsonBodyAsync(test))["strength"]!.GetValue<string>().ShouldBeOneOf("strong", "ok");
    }

    [Test, CancelAfter(300_000)]
    public async Task ServerRun_OnTwoVoices_ShouldMatchOnlyReaderA()
    {
        const string email = "engine-server@example.test";
        var person = await PersonAsync(email);
        await EnrolReaderAAsync(person, email);

        var id = await CreateAsync(person, TwoVoicesRequest("engine-server-run"));
        (await PutAudioAsync(person, id, await File.ReadAllBytesAsync(Clip("two-voices.mp3")), "audio/mpeg")).EnsureSuccessStatusCode();
        var read = await WaitForRunAsync(id);

        // Lines 0 and 2 are reader A's stretches, 1 and 3 reader B's.
        var numbers = read.Segments.OrderBy(s => s.Index).Select(s => s.EffectiveNumber).ToList();
        numbers[0].ShouldNotBeNull();
        numbers[2].ShouldBe(numbers[0], "reader A's two stretches should be one speaker");
        numbers[1].ShouldNotBe(numbers[0], "reader B should be another speaker than A");
        numbers[3].ShouldBe(numbers[1], "reader B's two stretches should be one speaker");
        var matched = (await Voice.ReadSpeakerMatchesAsync(id)).Where(s => s.VoiceMatch == VoiceMatch.Matched).ToList();
        matched.Count.ShouldBe(1, "exactly one speaker should be Matched");
        matched[0].Number.ShouldBe(numbers[0]!.Value);
    }

    [Test, CancelAfter(300_000)]
    public async Task PhoneHint_OnTwoVoices_ShouldMatchAAndSuggestB()
    {
        const string email = "engine-phone@example.test";
        var person = await PersonAsync(email);
        await EnrolReaderAAsync(person, email);
        var modelSha = (await Voice.ReadVoiceAsync(email)).Profile!.ModelSha;

        // The phone found A as speaker 1 and B as speaker 2, and its hint is on A's number.
        var forA = await PhoneRecordingAsync(person, "engine-phone-a");
        await PutPhoneSpeakersAsync(person, forA, ownerNumber: 1, modelSha);
        var matchesForA = await Voice.ReadSpeakerMatchesAsync(forA);
        matchesForA.Single(s => s.Number == 1).VoiceMatch.ShouldBe(VoiceMatch.Matched, "a hint on reader A should be Matched");
        matchesForA.Single(s => s.Number == 2).VoiceMatch.ShouldBe(VoiceMatch.None);

        // The same audio and speakers, with the hint on B's number: the server's own decision picks A, so B stays a suggestion.
        var forB = await PhoneRecordingAsync(person, "engine-phone-b");
        await PutPhoneSpeakersAsync(person, forB, ownerNumber: 2, modelSha);
        var matchesForB = await Voice.ReadSpeakerMatchesAsync(forB);
        matchesForB.Single(s => s.Number == 2).VoiceMatch.ShouldBe(VoiceMatch.Suggested, "a hint on reader B should be Suggested");
        matchesForB.Single(s => s.Number == 1).VoiceMatch.ShouldBe(VoiceMatch.None);
    }

    // Reader A's profile, made through the routes from the one-voice clip.
    private async Task EnrolReaderAAsync(HttpClient person, string email)
    {
        var consent = await ConsentAsync(person, "Reader A");
        await PostPartAsync(person, consent, 1, await WavOfAsync("one-voice.mp3", 0, 9500));
        await PostPartAsync(person, consent, 2, await WavOfAsync("one-voice.mp3", 9500, 9500));
        await PostPartAsync(person, consent, 3, await WavOfAsync("one-voice.mp3", 0, 19_000));
        using var created = await person.PostAsJsonAsync(ROOT, new { consentId = consent });
        (await JsonBodyAsync(created))["state"]!.GetValue<string>().ShouldBe("ready");
        (await Voice.ReadVoiceAsync(email)).Profile.ShouldNotBeNull();
    }

    // A recording with a line for each stretch of two-voices.mp3, so the lines say who spoke.
    private static CreateRecordingRequest TwoVoicesRequest(string externalId)
        => NewRequest(externalId, sourceKind: "file", title: "Two readers") with
        {
            DurationMs = 37_200,
            Segments = [.. TwoVoicesTurns.Select((turn, i) => new SegmentInput(turn.Start, turn.End, $"Line {i + 1} of the clip."))],
        };

    // A phone recording with C5 speakers whose turns follow the clip, no owner hint, and the clip as its audio.
    private static async Task<Guid> PhoneRecordingAsync(HttpClient person, string externalId)
    {
        var body = Golden.Load(PhoneSpeakersFixture.CreateGolden);
        body["externalId"] = externalId;
        body["durationMs"] = 37_200;
        body["segments"] = new JsonArray(TwoVoicesTurns.Select((turn, i) => (JsonNode)new JsonObject
        {
            ["startMs"] = turn.Start,
            ["endMs"] = turn.End,
            ["text"] = $"Line {i + 1} of the clip.",
            ["speaker"] = i % 2 + 1,
        }).ToArray());
        body["speakers"] = SpeakersBlock(ownerNumber: null, modelSha: null);
        using var created = await person.PostAsJsonAsync("/api/recordings", body);
        var id = Guid.Parse((await JsonBodyAsync(created))["id"]!.GetValue<string>());
        (await PutAudioAsync(person, id, await File.ReadAllBytesAsync(Clip("two-voices.mp3")), "audio/mpeg")).EnsureSuccessStatusCode();
        return id;
    }

    // The C6 body: the same turns, no names (a named speaker is Suggested at most), and the hint on one number.
    private static async Task PutPhoneSpeakersAsync(HttpClient person, Guid id, int ownerNumber, string modelSha)
    {
        var body = Golden.Load(PhoneSpeakersFixture.PutGolden);
        body["speakers"] = SpeakersBlock(ownerNumber, modelSha);
        body["segments"] = new JsonArray(Enumerable.Range(0, 4).Select(i => JsonValue.Create(i % 2 + 1)).ToArray());
        using var response = await person.PutAsJsonAsync($"/api/recordings/{id}/speakers/phone", body);
        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
    }

    private static JsonNode SpeakersBlock(int? ownerNumber, string? modelSha)
        => new JsonObject
        {
            ["engine"] = "pyannote-segmentation-3.0",
            ["expected"] = null,
            ["count"] = 2,
            ["names"] = new JsonArray(),
            ["turns"] = new JsonArray(TwoVoicesTurns.Select((turn, i) => (JsonNode)new JsonObject
            {
                ["startMs"] = turn.Start,
                ["endMs"] = turn.End,
                ["speaker"] = i % 2 + 1,
            }).ToArray()),
            ["owner"] = ownerNumber is { } number ? new JsonObject { ["number"] = number, ["score"] = 0.7, ["modelSha"] = modelSha } : null,
        };
}
