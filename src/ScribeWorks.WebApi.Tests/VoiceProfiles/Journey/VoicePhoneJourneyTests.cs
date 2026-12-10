using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Tests.VoiceProfiles.Kit;
using static ScribeWorks.WebApi.Tests.VoiceProfiles.Journey.JourneySteps;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Journey;

// The phone found the speakers (D19) and sends a hint about which one is its owner (D20). The create golden hints speaker 2 and
// names 1 and 3; the replace golden hints speaker 3 and names 1 and 2, so each hint is on an unnamed speaker and can end Matched.
// Throughout, no match, hint or "Yes, it's me" raises speakers.named (D30).
[TestFixture]
public class VoicePhoneJourneyTests : VoicePhoneJourneyFixture
{
    [Test]
    public async Task Journey_PhoneHintWithoutAudio_ShouldSuggestThenConfirm()
    {
        var person = await EnrolledPersonAsync("phone-journey-suggest@example.test");
        var ownerName = await NameOfAsync(person);

        var id = await PostCreateAsync(person, HintedCreateBody("phone-journey-suggest"));

        var hinted = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2);
        hinted.VoiceMatch.ShouldBe(VoiceMatch.Suggested);
        hinted.VoiceScore.ShouldBe(0.72);
        hinted.Name.ShouldBeNull();
        RowOf(await SpeakersOfAsync(person, id), 2)["match"]!.GetValue<string>().ShouldBe("suggested");
        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldNotContain(r => r.VoiceMatch == VoiceMatch.Matched);

        (await SayIsMeAsync(person, id, 2, isMe: true)).EnsureSuccessStatusCode();

        var confirmed = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2);
        confirmed.VoiceMatch.ShouldBe(VoiceMatch.Confirmed);
        confirmed.Name.ShouldBe(ownerName);
        RowOf(await SpeakersOfAsync(person, id), 2)["match"]!.GetValue<string>().ShouldBe("matched");
        ShouldHaveRaisedNoSpeakersNamed(id);
    }

    [Test]
    public async Task Journey_PhoneHintWithAudio_ShouldMatchAndClearOnNullHint()
    {
        var person = await EnrolledPersonAsync("phone-journey-audio@example.test");
        var ownerName = await NameOfAsync(person);
        var id = await PostCreateAsync(person, HintedCreateBody("phone-journey-audio", hint: false));
        (await PutAudioAsync(person, id, new byte[2048])).EnsureSuccessStatusCode();
        VoiceReader.Script(id.ToString("N"), (1, OtherVoice(9)), (2, OtherVoice(10)), (3, OwnerVoice(5)));

        (await ReplaceAsync(person, id, HintedReplaceBody())).EnsureSuccessStatusCode();

        var matched = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 3);
        matched.VoiceMatch.ShouldBe(VoiceMatch.Matched);
        matched.Name.ShouldBe(ownerName);
        RowOf(await SpeakersOfAsync(person, id), 3)["match"]!.GetValue<string>().ShouldBe("matched");

        (await ReplaceAsync(person, id, HintedReplaceBody(hint: false))).EnsureSuccessStatusCode();

        var cleared = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 3);
        cleared.VoiceMatch.ShouldBe(VoiceMatch.None);
        cleared.Name.ShouldBeNull();
        cleared.VoiceScore.ShouldBeNull();
        RowOf(await SpeakersOfAsync(person, id), 3)["match"].ShouldBeNull();
        ShouldHaveRaisedNoSpeakersNamed(id);
    }

    [Test]
    public async Task Journey_PhoneHintThenAudio_ShouldMatchWhenTheAudioArrives()
    {
        var person = await EnrolledPersonAsync("phone-journey-then-audio@example.test");
        var ownerName = await NameOfAsync(person);
        var id = await PostCreateAsync(person, HintedCreateBody("phone-journey-then-audio"));
        (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2).VoiceMatch.ShouldBe(VoiceMatch.Suggested);
        VoiceReader.Script(id.ToString("N"), (1, OtherVoice(9)), (2, OwnerVoice(5)), (3, OtherVoice(10)), (4, OtherVoice(11)));

        (await PutAudioAsync(person, id, new byte[2048])).EnsureSuccessStatusCode();

        var matched = await PollForAsync(
            async () => (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2),
            row => row.VoiceMatch == VoiceMatch.Matched,
            "the queued check never matched the hinted speaker");
        matched.Name.ShouldBe(ownerName);
        RowOf(await SpeakersOfAsync(person, id), 2)["match"]!.GetValue<string>().ShouldBe("matched");
        ShouldHaveRaisedNoSpeakersNamed(id);
    }

    [Test]
    public async Task Journey_ShouldRaiseNoSpeakersNamedForMatchNames()
    {
        var person = await EnrolledPersonAsync("phone-journey-events@example.test");

        // A hint, a hint the audio then matches, and "Yes, it's me", on three recordings.
        var hinted = await PostCreateAsync(person, HintedCreateBody("phone-journey-events-hint"));
        (await SayIsMeAsync(person, hinted, 2, isMe: true)).EnsureSuccessStatusCode();
        var withAudio = await PostCreateAsync(person, HintedCreateBody("phone-journey-events-audio"));
        VoiceReader.Script(withAudio.ToString("N"), (1, OtherVoice(9)), (2, OwnerVoice(5)), (3, OtherVoice(10)), (4, OtherVoice(11)));
        (await PutAudioAsync(person, withAudio, new byte[2048])).EnsureSuccessStatusCode();
        await PollForAsync(
            async () => (await Voice.ReadSpeakerMatchesAsync(withAudio)).Single(r => r.Number == 2),
            row => row.VoiceMatch == VoiceMatch.Matched,
            "the queued check never matched the hinted speaker");

        ShouldHaveRaisedNoSpeakersNamed(hinted);
        ShouldHaveRaisedNoSpeakersNamed(withAudio);

        // The double does see a hand rename, so the empty lists above mean something.
        var speakers = await SpeakersOfAsync(person, hinted);
        var id = RowOf(speakers, 3)["id"]!.GetValue<string>();
        (await person.PatchAsJsonAsync($"/api/recordings/{hinted}/speakers/{id}", new { name = "Lena" })).EnsureSuccessStatusCode();
        Events.All.Where(e => e.RecordingId == hinted).ShouldContain(e => e.Type == ScribeWorks.WebApi.Features.Events.EventTypes.SPEAKERS_NAMED);
    }
}
