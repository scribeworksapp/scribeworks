using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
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
            var row = await db.Recordings.SingleAsync(r => r.Id == id);
            row.TranscribeState = TranscribeState.Failed;
            row.TranscribeAttempts = 2;
            row.TranscribeError = "The model ran out of memory.";
            row.TranscribeClaimedBy = "instance-1";
            row.TranscribeProgress = 40;
            row.TranscribeLeaseUntil = Clock.GetUtcNow();
        });
        Clock.Advance(TimeSpan.FromMinutes(5));

        var response = await AskAsync(Client, id);

        response.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        var body = (await JsonOf(response))!;
        (body["state"]!.GetValue<string>(), body["queuePosition"]!.GetValue<int>(), body["canRetry"]!.GetValue<bool>()).ShouldBe(("queued", 1, false));
        var row = await RowAsync(id);
        (row.TranscribeState, row.TranscribeAttempts, row.TranscribeError, row.TranscribeClaimedBy, row.TranscribeQueuedAt)
            .ShouldBe((TranscribeState.Queued, 0, null, null, Clock.GetUtcNow()));
        (row.TranscribeProgress, row.TranscribeLeaseUntil).ShouldBe((0, null));
    }

    [TestCase(null, TURBO)]
    [TestCase(COHERE, COHERE)]
    public async Task Ask_ForAPhoneRecordingWithAudio_ShouldQueueItWithTheModelAskedForOrTheDefault(string? asked, string used)
    {
        await OfferAsync(true, false, TURBO, COHERE, TURBO);
        var id = await PhoneRecordingWithAudioAsync("k4-again");

        var response = await AskAsync(Client, id, asked);

        response.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        var row = await RowAsync(id);
        (row.TranscribeState, row.TranscribeModel, row.TranscribeModelNote).ShouldBe((TranscribeState.Queued, used, null));
    }

    [Test]
    public async Task Ask_WithNoModelOnARecordingWhoseModelIsGone_ShouldUseTheDefaultAndSayWhy()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await QueuedForServerAsync("k4-gone");
        await ChangeDbAsync(async db =>
        {
            var row = await db.Recordings.SingleAsync(r => r.Id == id);
            row.TranscribeState = TranscribeState.Failed;
            row.TranscribeModel = COHERE;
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
            (await db.Recordings.SingleAsync(r => r.Id == id)).SpeakersState = SpeakersState.Running;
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

    [Test]
    public async Task Ask_ForTheCloudDefaultBeforeAgreeingToItsProvider_ShouldAnswer409AndQueueNothing()
    {
        await OfferAsync(true, true, CloudRef, CloudRef);
        var id = await PhoneRecordingWithAudioAsync("k4-no-consent");

        (await ConflictBodyAsync(await AskAsync(Client, id))).ShouldContain("server_transcription_off");

        (await RowAsync(id)).TranscribeState.ShouldBe(TranscribeState.None);
    }

    [Test]
    public async Task Ask_WithAModelThatIsNotASpeechModelRef_ShouldAnswer400()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await PhoneRecordingWithAudioAsync("k4-bad-ref");

        (await AskAsync(Client, id, "not-a-ref")).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Ask_ForADeletedRecording_ShouldAnswer404()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await PhoneRecordingWithAudioAsync("k4-deleted");
        await ChangeDbAsync(async db => (await db.Recordings.SingleAsync(r => r.Id == id)).DeletedAt = Clock.GetUtcNow());

        (await AskAsync(Client, id)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [TestCase(TranscribeState.Queued, HttpStatusCode.Conflict)]
    [TestCase(TranscribeState.Running, HttpStatusCode.Conflict)]
    [TestCase(TranscribeState.Done, HttpStatusCode.Accepted)]
    public async Task FindSpeakers_WhileTheServerTranscribes_ShouldWaitForTheLines(TranscribeState state, HttpStatusCode expected)
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await QueuedForServerAsync($"k4-identify-{state}");
        await SetTranscribeAsync(id, state);

        (await Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/identify", new { keepFixes = true, expectedSpeakers = (int?)null })).StatusCode.ShouldBe(expected);
    }

    [Test]
    public async Task Ask_TwiceAtOnce_ShouldQueueItOnce()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await PhoneRecordingWithAudioAsync("k4-twice");

        var answers = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => AskAsync(Client, id)));

        answers.Count(a => a.StatusCode == HttpStatusCode.Accepted).ShouldBe(1);
        answers.Count(a => a.StatusCode == HttpStatusCode.Conflict).ShouldBe(3);
    }

    // "Transcribe on this phone" after the server failed, or instead of waiting for it (S4).
    [TestCase(TranscribeState.Failed)]
    [TestCase(TranscribeState.Queued)]
    [TestCase(TranscribeState.Running)]
    public async Task PhoneLines_ForARecordingMadeForTheServer_ShouldEndTheServerJobAnnounceItAndFindSpeakers(TranscribeState state)
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await QueuedForServerAsync($"k4-phone-{state}");
        await SetTranscribeAsync(id, state);
        Outlet.Clear();

        (await Client.PutAsJsonAsync($"/api/recordings/{id}/transcript", new ReplaceTranscriptRequest(
            "Phone", "en", "phone-engine", null, null, [new SegmentInput(0, 4000, "from the phone", null)]))).EnsureSuccessStatusCode();

        (await RowAsync(id)).TranscribeState.ShouldBe(TranscribeState.None);
        (await TranscriptionOfAsync(Client, id))["state"]!.GetValue<string>().ShouldBe("none");
        (await Outlet.NextAsync()).Type.ShouldBe(EventTypes.TRANSCRIPT_READY);
        (await ReadSpeakersAsync(id)).State.ShouldNotBe(SpeakersState.None);
    }

    private async Task<Guid> PhoneRecordingWithAudioAsync(string key)
    {
        var response = await Client.PostAsJsonAsync("/api/recordings", NewRequest(key));
        response.EnsureSuccessStatusCode();
        var id = (await response.Content.ReadFromJsonAsync<ScribeWorks.WebApi.Features.Recordings.Contracts.CreateRecordingResponse>())!.Id;
        // Straight to the row: an upload would start a speakers run, and whether it has ended decides if the recording is busy.
        await ChangeDbAsync(async db =>
        {
            var row = await db.Recordings.SingleAsync(r => r.Id == id);
            row.AudioBlobKey = id.ToString("N");
            row.SpeakersState = SpeakersState.Done;
        });
        return id;
    }

    private static async Task<string> ConflictBodyAsync(HttpResponseMessage response)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        return await response.Content.ReadAsStringAsync();
    }
}
