using System.Net;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Hooks;

// Owner matching is told when a recording's audio has been stored, so a phone's hint can be checked against it (D34).
[TestFixture]
public class AudioArrivalHookTests : VoicePhoneSpeakersFixture
{
    protected override bool UseRecordingMatching => true;

    [Test]
    public async Task PutAudio_ShouldTellMatchingTheRecordingOnce()
    {
        var id = await CreateWithPhoneSpeakersAsync("arrival-once");

        (await PutAudioAsync(Client, id, new byte[2048])).EnsureSuccessStatusCode();

        Matching.ArrivedFor(id).ShouldBe([id]);
    }

    [Test]
    public async Task PutAudio_WhenRefused415_ShouldNotTellMatching()
    {
        var id = await CreateWithPhoneSpeakersAsync("arrival-415");

        var response = await PutAudioAsync(Client, id, new byte[2048], "text/plain");

        response.StatusCode.ShouldBe(HttpStatusCode.UnsupportedMediaType);
        Matching.ArrivedFor(id).ShouldBeEmpty();
    }
}
