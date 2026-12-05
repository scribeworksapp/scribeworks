using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers;

// Identify again (K3): queue a run with the person's choices on a recording that has audio and is idle.
[TestFixture]
public class IdentifyTests : SpeakerJobsFixture
{
    [Test]
    public async Task Identify_ShouldReply202WithStateQueued()
    {
        var id = await CreateSettledAsync("identify-queued");
        var blocker = await HoldTheRunnerAsync("identify-queued-blocker");

        var response = await IdentifyAsync(id, keepFixes: true, expectedSpeakers: null);

        response.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        var body = await JsonOf(response);
        body!["id"]!.GetValue<Guid>().ShouldBe(id);
        body["speakers"]!["state"]!.GetValue<string>().ShouldBe("queued");
        await FinishAsync(blocker, id);
    }

    [Test]
    public async Task Identify_ShouldQueueWithKeepFixesAndExpectedSpeakers()
    {
        var id = await CreateSettledAsync("identify-choices");
        var blocker = await HoldTheRunnerAsync("identify-choices-blocker");

        (await IdentifyAsync(id, keepFixes: true, expectedSpeakers: 3)).StatusCode.ShouldBe(HttpStatusCode.Accepted);

        var queued = await ReadSpeakersAsync(id);
        queued.State.ShouldBe(SpeakersState.Queued);
        queued.KeepFixes.ShouldBeTrue();
        queued.Expected.ShouldBe(3);
        await FinishAsync(blocker, id);
        CallsFor(id)[^1].ExpectedSpeakers.ShouldBe(3);
        Results.Calls.Last(c => c.RecordingId == id).KeepFixes.ShouldBeTrue();
    }

    [Test]
    public async Task Identify_WhenNoAudio_ShouldBe409NeedsAudio()
    {
        var id = await CreateAsync(Client, NewRequest("identify-no-audio"));

        var response = await IdentifyAsync(id, keepFixes: false, expectedSpeakers: null);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("needs_audio");
    }

    private static IEnumerable<TestCaseData> InvalidIdentifyBodies()
    {
        yield return new TestCaseData(new { }).SetName("Identify_WhenKeepFixesIsMissing_ShouldBe400InvalidRequest");
        yield return new TestCaseData(new { keepFixes = true, expectedSpeakers = 0 }).SetName("Identify_WhenExpectedSpeakersIs0_ShouldBe400InvalidRequest");
        yield return new TestCaseData(new { keepFixes = true, expectedSpeakers = 51 }).SetName("Identify_WhenExpectedSpeakersIs51_ShouldBe400InvalidRequest");
    }

    [TestCaseSource(nameof(InvalidIdentifyBodies))]
    public async Task Identify_WhenBodyInvalid_ShouldBe400InvalidRequest(object body)
    {
        var id = await CreateSettledAsync($"identify-invalid-{Guid.NewGuid():N}");

        var response = await Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/identify", body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("invalid_request");
    }

    [Test]
    public async Task Identify_WhenBusy_ShouldBe409SpeakersBusy()
    {
        Diarizer.Hold();
        var id = await CreateWithAudioAsync("identify-busy");
        await WaitUntilHeldAsync();

        var response = await IdentifyAsync(id, keepFixes: false, expectedSpeakers: null);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("speakers_busy");
        Diarizer.Release();
        await WaitForStateAsync(id, SpeakersState.Done);
    }

    [Test]
    public async Task Identify_AfterAFailure_ShouldRunAgain()
    {
        Diarizer.ScriptFailure("The audio is too short to tell voices apart.");
        var id = await CreateWithAudioAsync("identify-retry");
        await WaitForStateAsync(id, SpeakersState.Failed);
        Diarizer.Script(new SpeakerTurn(0, 4000, 0));

        var response = await IdentifyAsync(id, keepFixes: false, expectedSpeakers: null);

        response.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        var read = await WaitForStateAsync(id, SpeakersState.Done);
        read.Error.ShouldBeNull();
        CallsFor(id).Count.ShouldBe(2);
    }

    private Task<HttpResponseMessage> IdentifyAsync(Guid id, bool keepFixes, int? expectedSpeakers)
        => Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/identify", new { keepFixes, expectedSpeakers });

    // Puts the runner on another recording and holds it there, so a recording asked for after that waits in the queue.
    private async Task<Guid> HoldTheRunnerAsync(string externalId)
    {
        Diarizer.Hold();
        var blocker = await CreateWithAudioAsync(externalId);
        await WaitUntilHeldAsync();
        return blocker;
    }

    private async Task FinishAsync(Guid blocker, Guid queued)
    {
        Diarizer.Release();
        await WaitForStateAsync(blocker, SpeakersState.Done);
        await WaitForStateAsync(queued, SpeakersState.Done);
    }
}
