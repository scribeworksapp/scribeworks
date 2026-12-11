using System.Net.Http.Json;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Hooks;

// The phone's owner hint handed to owner matching on both phone paths (C5 create, C6 replace).
[TestFixture]
public class PhoneHintHookTests : VoicePhoneSpeakersFixture
{
    protected override bool UseRecordingMatching => true;

    [SetUp]
    public void ResetHook() => Matching.OnPhoneHint = null;


    [Test]
    public async Task Create_WithAnOwnerHint_ShouldHandItToMatchingWithoutAudio()
    {
        var id = await CreateWithPhoneSpeakersAsync("hint-create");

        var hint = Matching.HintsFor(id).ShouldHaveSingleItem();
        hint.HasAudio.ShouldBeFalse();
        var golden = Golden.Load(CreateGolden)["speakers"]!["owner"]!;
        hint.Hint.ShouldNotBeNull();
        hint.Hint.Number.ShouldBe(golden["number"]!.GetValue<int>());
        hint.Hint.Score.ShouldBe(golden["score"]!.GetValue<double>());
        hint.Hint.ModelSha.ShouldBe(golden["modelSha"]!.GetValue<string>());
    }

    [Test]
    public async Task Create_WithoutAnOwner_ShouldHandMatchingNull()
    {
        var body = CreateBody("hint-create-none");
        body["speakers"]!.AsObject().Remove("owner");

        var response = await Client.PostAsJsonAsync("/api/recordings", body);
        response.EnsureSuccessStatusCode();
        var id = Guid.Parse((await JsonOf(response))!["id"]!.GetValue<string>());

        var hint = Matching.HintsFor(id).ShouldHaveSingleItem();
        hint.Hint.ShouldBeNull();
        hint.HasAudio.ShouldBeFalse();
    }

    [Test]
    public async Task Replace_WithAudio_ShouldHandTheHintToMatchingAfterCommitWithAudioTrue()
    {
        var id = await CreateWithPhoneSpeakersAsync("hint-replace-audio");
        (await PutAudioAsync(Client, id, new byte[2048])).EnsureSuccessStatusCode();
        List<int> seenInside = [];
        Matching.OnPhoneHint = async _ => seenInside.AddRange((await ReadSpeakersAsync(id)).Speakers.Select(s => s.Number));

        (await PutPhoneSpeakersAsync(id, PutBody())).EnsureSuccessStatusCode();

        var hint = Matching.HintsFor(id)[^1];
        hint.HasAudio.ShouldBeTrue();
        hint.Hint!.Number.ShouldBe(Golden.Load(PutGolden)["speakers"]!["owner"]!["number"]!.GetValue<int>());
        // Committed: another connection already sees the replaced speakers when the hint is handed over.
        seenInside.ShouldBe((await ReadSpeakersAsync(id)).Speakers.Select(s => s.Number));
        seenInside.ShouldContain(2);
        Matching.HintsFor(id).Count.ShouldBe(2);
    }

    [Test]
    public async Task Replace_WithoutAudio_ShouldPassAudioFalse()
    {
        var id = await CreateWithPhoneSpeakersAsync("hint-replace-no-audio");

        (await PutPhoneSpeakersAsync(id, PutBody())).EnsureSuccessStatusCode();

        var hint = Matching.HintsFor(id)[^1];
        hint.HasAudio.ShouldBeFalse();
        hint.Hint.ShouldNotBeNull();
    }
}
