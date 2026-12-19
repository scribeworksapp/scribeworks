using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Transcription.Data;

namespace ScribeWorks.WebApi.Tests.Transcription.Requests;

// K5: what the recording page says about the server's transcription.
[TestFixture]
public class PageStatusTests : ServerRequestsFixture
{
    [Test]
    public async Task Page_OfAPhoneRecording_ShouldBeNone()
    {
        var response = await Client.PostAsJsonAsync("/api/recordings", NewRequest("k5-none"));
        var id = (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;

        var t = await TranscriptionOfAsync(Client, id);

        t["state"]!.GetValue<string>().ShouldBe("none");
        t["canRetry"]!.GetValue<bool>().ShouldBeFalse();
        t["statusLabel"].ShouldBeNull();
    }

    [Test]
    public async Task Page_WhileWaitingForAudio_ShouldSayWhatItWaitsFor()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await CreatedForServerAsync("k5-waiting");

        var t = await TranscriptionOfAsync(Client, id);

        t["state"]!.GetValue<string>().ShouldBe("waiting_audio");
        t["statusLabel"]!.GetValue<string>().ShouldBe("Waiting for the audio to reach the server");
        t["modelLabel"]!.GetValue<string>().ShouldBe("Whisper large-v3-turbo · int8");
    }

    [Test]
    public async Task Page_OfTwoQueuedRecordings_ShouldGivePositionsOneAndTwo()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var first = await QueuedForServerAsync("k5-first");
        Clock.Advance(TimeSpan.FromMinutes(1));
        var second = await QueuedForServerAsync("k5-second");

        var one = await TranscriptionOfAsync(Client, first);
        var two = await TranscriptionOfAsync(Client, second);

        (one["queuePosition"]!.GetValue<int>(), one["statusLabel"]!.GetValue<string>()).ShouldBe((1, "Waiting for the server · 1st in line"));
        (two["queuePosition"]!.GetValue<int>(), two["statusLabel"]!.GetValue<string>()).ShouldBe((2, "Waiting for the server · 2nd in line"));
    }

    [Test]
    public async Task Page_QueuePosition_ShouldCountAnotherPersonsRecordingsToo()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var email = "k5-other@example.test";
        await TestUsers.ApprovedAsync(email);
        using var other = ClientFor(email);
        var theirs = await QueuedForServerAsync("k5-theirs", other);
        Clock.Advance(TimeSpan.FromMinutes(1));
        var mine = await QueuedForServerAsync("k5-mine");

        (await TranscriptionOfAsync(Client, mine))["queuePosition"]!.GetValue<int>().ShouldBe(2);
        (await TranscriptionOfAsync(other, theirs))["queuePosition"]!.GetValue<int>().ShouldBe(1);
    }

    [Test]
    public async Task Page_WhileRunning_ShouldShowProgress()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await QueuedForServerAsync("k5-running");
        await ChangeDbAsync(async db =>
        {
            var row = db.Recordings.Single(r => r.Id == id);
            row.TranscribeState = TranscribeState.Running;
            row.TranscribeProgress = 42;
            await Task.CompletedTask;
        });

        var t = await TranscriptionOfAsync(Client, id);

        (t["state"]!.GetValue<string>(), t["progressPct"]!.GetValue<int>(), t["statusLabel"]!.GetValue<string>())
            .ShouldBe(("running", 42, "Transcribing on the server · 42%"));
        t["queuePosition"].ShouldBeNull();
    }

    [Test]
    public async Task Page_WhenFailed_ShouldGiveTheOwnerTheReasonAndRetryButNotAViewer()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await QueuedForServerAsync("k5-failed");
        await ChangeDbAsync(async db =>
        {
            var row = db.Recordings.Single(r => r.Id == id);
            row.TranscribeState = TranscribeState.Failed;
            row.TranscribeError = "The server could not transcribe this recording. It tried twice.";
            await Task.CompletedTask;
        });
        var email = "k5-viewer@example.test";
        await TestUsers.ApprovedAsync(email);
        using var viewer = ClientFor(email);
        (await ShareAsync(Client, id, await UserIdOfAsync(Client, email))).EnsureSuccessStatusCode();

        var owner = await TranscriptionOfAsync(Client, id);
        var seen = await TranscriptionOfAsync(viewer, id);

        (owner["state"]!.GetValue<string>(), owner["canRetry"]!.GetValue<bool>(), owner["errorLabel"]!.GetValue<string>())
            .ShouldBe(("failed", true, "The server could not transcribe this recording. It tried twice."));
        (seen["state"]!.GetValue<string>(), seen["canRetry"]!.GetValue<bool>()).ShouldBe(("failed", false));
    }

    [Test]
    public async Task Page_WhenDone_ShouldNameTheModelItRanOn()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await QueuedForServerAsync("k5-done");
        await SetTranscribeAsync(id, TranscribeState.Done);

        var t = await TranscriptionOfAsync(Client, id);

        t["state"]!.GetValue<string>().ShouldBe("done");
        t["whereLabel"]!.GetValue<string>().ShouldBe("Transcribed on the server · Whisper large-v3-turbo · int8");
    }

    [Test]
    public async Task Page_OfACloudModel_ShouldUseTheOffersLabel()
    {
        await ConsentAsync();
        await OfferAsync(true, true, TURBO, TURBO, CloudRef);
        var id = await CreatedForServerAsync("k5-cloud", CloudRef);

        (await TranscriptionOfAsync(Client, id))["modelLabel"]!.GetValue<string>().ShouldBe("Whisper (OpenAI)");
    }
}
