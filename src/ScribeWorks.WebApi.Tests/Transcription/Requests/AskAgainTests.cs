using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Transcription.Data;

namespace ScribeWorks.WebApi.Tests.Transcription.Requests;

// K4: ask the server to transcribe a recording.
[TestFixture]
public class AskAgainTests : ServerRequestsFixture
{
    [Test]
    public async Task Ask_AsTheOwnerOfAFailedRecording_ShouldAnswer202QueueItAndClearTheFailure()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await QueuedForServerAsync("k4-owner");
        await ChangeDbAsync(async db =>
        {
            var row = db.Recordings.Single(r => r.Id == id);
            row.TranscribeState = TranscribeState.Failed;
            row.TranscribeAttempts = 2;
            row.TranscribeError = "The model ran out of memory.";
            row.TranscribeClaimedBy = "instance-1";
            await Task.CompletedTask;
        });
        Clock.Advance(TimeSpan.FromMinutes(5));

        var response = await AskAsync(Client, id);

        response.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        var body = (await JsonOf(response))!;
        (body["state"]!.GetValue<string>(), body["queuePosition"]!.GetValue<int>(), body["canRetry"]!.GetValue<bool>()).ShouldBe(("queued", 1, false));
        var row = await RowAsync(id);
        (row.TranscribeState, row.TranscribeAttempts, row.TranscribeError, row.TranscribeClaimedBy, row.TranscribeQueuedAt)
            .ShouldBe((TranscribeState.Queued, 0, null, null, Clock.GetUtcNow()));
    }

    [Test]
    public async Task Ask_ForAPhoneRecordingWithAudio_ShouldQueueItWithTheServerDefault()
    {
        await OfferAsync(true, false, TURBO, TURBO, COHERE);
        var id = await PhoneRecordingWithAudioAsync("k4-again");

        var response = await AskAsync(Client, id, COHERE);

        response.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        var row = await RowAsync(id);
        (row.TranscribeState, row.TranscribeModel, row.TranscribeModelNote).ShouldBe((TranscribeState.Queued, COHERE, null));
    }

    [Test]
    public async Task Ask_WithNoModelOnARecordingWhoseModelIsGone_ShouldUseTheDefaultAndSayWhy()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await QueuedForServerAsync("k4-gone");
        await ChangeDbAsync(async db =>
        {
            var row = db.Recordings.Single(r => r.Id == id);
            row.TranscribeState = TranscribeState.Failed;
            row.TranscribeModel = COHERE;
            await Task.CompletedTask;
        });

        (await AskAsync(Client, id)).StatusCode.ShouldBe(HttpStatusCode.Accepted);

        var row = await RowAsync(id);
        row.TranscribeModel.ShouldBe(TURBO);
        row.TranscribeModelNote.ShouldNotBeNull();
    }

    [Test]
    public async Task Ask_AsAViewer_ShouldAnswer404AndChangeNothing()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await PhoneRecordingWithAudioAsync("k4-viewer");
        var email = "k4-viewer@example.test";
        await TestUsers.ApprovedAsync(email);
        using var viewer = ClientFor(email);
        (await ShareAsync(Client, id, await UserIdOfAsync(Client, email))).EnsureSuccessStatusCode();

        (await AskAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.NotFound);

        (await RowAsync(id)).TranscribeState.ShouldBe(TranscribeState.None);
    }

    [TestCase(TranscribeState.Queued)]
    [TestCase(TranscribeState.Running)]
    public async Task Ask_WhileTheServerHasItQueuedOrRunning_ShouldAnswer409Busy(TranscribeState state)
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await QueuedForServerAsync("k4-busy");
        await SetTranscribeAsync(id, state);

        (await ConflictBodyAsync(await AskAsync(Client, id))).ShouldContain("transcript_busy");
    }

    [Test]
    public async Task Ask_WhileSpeakersAreRunning_ShouldAnswer409Busy()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await PhoneRecordingWithAudioAsync("k4-speakers");
        await ChangeDbAsync(async db =>
        {
            db.Recordings.Single(r => r.Id == id).SpeakersState = SpeakersState.Running;
            await Task.CompletedTask;
        });

        (await ConflictBodyAsync(await AskAsync(Client, id))).ShouldContain("transcript_busy");
    }

    [Test]
    public async Task Ask_WithNoAudioOnTheServer_ShouldAnswer409()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await CreatedForServerAsync("k4-no-audio");

        (await ConflictBodyAsync(await AskAsync(Client, id))).ShouldContain("no_audio_on_server");

        (await RowAsync(id)).TranscribeState.ShouldBe(TranscribeState.WaitingAudio);
    }

    [Test]
    public async Task Ask_WhenTheSwitchIsOff_ShouldAnswer409()
    {
        await OfferAsync(false, false, TURBO, TURBO);
        var id = await PhoneRecordingWithAudioAsync("k4-off");

        (await ConflictBodyAsync(await AskAsync(Client, id))).ShouldContain("server_transcription_off");
    }

    private async Task<Guid> PhoneRecordingWithAudioAsync(string key)
    {
        var response = await Client.PostAsJsonAsync("/api/recordings", NewRequest(key));
        response.EnsureSuccessStatusCode();
        var id = (await response.Content.ReadFromJsonAsync<ScribeWorks.WebApi.Features.Recordings.Contracts.CreateRecordingResponse>())!.Id;
        Diarizer.Hold();
        (await PutAudioAsync(Client, id, new byte[2048])).EnsureSuccessStatusCode();
        Diarizer.Release();
        await ChangeDbAsync(async db =>
        {
            db.Recordings.Single(r => r.Id == id).SpeakersState = SpeakersState.Done;
            await Task.CompletedTask;
        });
        return id;
    }

    private static async Task<string> ConflictBodyAsync(HttpResponseMessage response)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        return await response.Content.ReadAsStringAsync();
    }
}
