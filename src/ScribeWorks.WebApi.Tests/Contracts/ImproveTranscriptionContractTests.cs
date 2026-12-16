using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Tests.Corrections;

namespace ScribeWorks.WebApi.Tests.Contracts;

// C2 for the opt-in against src/contracts/improve-transcription/: the real replies in each state, and every golden through its C# type.
[TestFixture]
public class ImproveTranscriptionContractTests : CorrectionsFixture
{
    private const string URL = "/api/settings/improve-transcription";

    [Test]
    public async Task ImproveTranscription_WhenJoined_ShouldMatchGolden()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("improve-contract-joined@example.test"));
        await RecordingAsync(person, withAudio: true);

        var response = await person.PutAsJsonAsync(URL, Golden.Load("improve-transcription/set-request.json"));

        response.EnsureSuccessStatusCode();
        var body = await JsonOf(response);
        ContractShape.AssertMatches(body, "improve-transcription/improve-transcription.json");
        body!["joined"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task ImproveTranscription_WhenAudioButNotJoined_ShouldMatchGolden()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("improve-contract-not-joined@example.test"));
        await RecordingAsync(person, withAudio: true);

        var body = await JsonOf(await person.GetAsync(URL));

        ContractShape.AssertMatches(body, "improve-transcription/improve-transcription-not-joined.json");
        body!["joined"]!.GetValue<bool>().ShouldBeFalse();
        body["canJoin"]!.GetValue<bool>().ShouldBeTrue();
        // A null in a golden matches any value, so the two null labels are asserted on the real reply.
        body.AsObject().ContainsKey("sinceLabel").ShouldBeTrue();
        body["sinceLabel"].ShouldBeNull();
        body.AsObject().ContainsKey("needsAudioLabel").ShouldBeTrue();
        body["needsAudioLabel"].ShouldBeNull();
    }

    [Test]
    public async Task ImproveTranscription_WhenNoAudio_ShouldMatchGolden()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("improve-contract-no-audio@example.test"));

        var body = await JsonOf(await person.GetAsync(URL));

        ContractShape.AssertMatches(body, "improve-transcription/improve-transcription-no-audio.json");
        body!["needsAudioLabel"]!.GetValue<string>().ShouldBe(Golden.Load("improve-transcription/improve-transcription-no-audio.json")["needsAudioLabel"]!.GetValue<string>());
    }

    [Test]
    public async Task ImproveTranscription_WhenServerSwitchOff_ShouldMatchGolden()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("improve-contract-off@example.test"));

        await WithServerSwitchAsync(false, async () =>
        {
            var body = await JsonOf(await person.GetAsync(URL));
            ContractShape.AssertMatches(body, "improve-transcription/improve-transcription-off.json");
            body!["shown"]!.GetValue<bool>().ShouldBeFalse();
        });
    }

    [Test]
    public void ImproveTranscription_WhenRoundTripped_ShouldMatchGoldens()
    {
        ContractErrors.RoundTrip<ImproveTranscriptionView>("improve-transcription/improve-transcription.json").Joined.ShouldBeTrue();
        ContractErrors.RoundTrip<ImproveTranscriptionView>("improve-transcription/improve-transcription-not-joined.json").CanJoin.ShouldBeTrue();
        ContractErrors.RoundTrip<ImproveTranscriptionView>("improve-transcription/improve-transcription-no-audio.json").CanJoin.ShouldBeFalse();
        ContractErrors.RoundTrip<ImproveTranscriptionView>("improve-transcription/improve-transcription-off.json").Shown.ShouldBeFalse();
        ContractErrors.RoundTrip<SetImproveTranscriptionRequest>("improve-transcription/set-request.json").Joined.ShouldBeTrue();
    }

    [TestCase("no_audio_on_server", "improve-transcription/error-no-audio-on-server.json")]
    [TestCase("improve_transcription_off", "improve-transcription/error-improve-transcription-off.json")]
    public async Task ImproveTranscription_WhenRefused_ShouldMatchErrorGolden(string code, string golden)
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync($"improve-contract-{code}@example.test"));
        await RecordingAsync(person, withAudio: code == "improve_transcription_off");

        async Task AssertRefusedAsync()
        {
            var response = await person.PutAsJsonAsync(URL, new SetImproveTranscriptionRequest(true));
            ((int)response.StatusCode).ShouldBe(409);
            var body = await JsonOf(response);
            ContractShape.AssertMatches(body, golden);
            body!["error"]!.GetValue<string>().ShouldBe(code);
        }

        if (code == "improve_transcription_off")
        {
            await WithServerSwitchAsync(false, AssertRefusedAsync);
        }
        else
        {
            await AssertRefusedAsync();
        }

        ContractErrors.RoundTrip<ErrorResponse>(golden).Error.ShouldBe(code);
    }
}
