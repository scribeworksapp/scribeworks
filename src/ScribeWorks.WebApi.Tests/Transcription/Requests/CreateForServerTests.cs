using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Transcription.Data;

namespace ScribeWorks.WebApi.Tests.Transcription.Requests;

// K3: a create that asks the server to transcribe.
[TestFixture]
public class CreateForServerTests : ServerRequestsFixture
{
    [Test]
    public async Task Create_WithTranscribeOn_ShouldWaitForAudioWithNoLinesAndRaiseOnlyUploaded()
    {
        await OfferAsync(true, false, TURBO, TURBO);

        var id = await CreatedForServerAsync("k3-create");

        var row = await RowAsync(id);
        (row.TranscribeState, row.TranscribeModel, row.TranscribeModelNote).ShouldBe((TranscribeState.WaitingAudio, TURBO, null));
        var page = await JsonOf(await Client.GetAsync($"/api/recordings/{id}"));
        page!["segments"]!.AsArray().ShouldBeEmpty();
        // A phone recording made afterwards raises transcript.ready; nothing of that kind came before the upload event of ours.
        (await Outlet.NextForAsync(id)).Type.ShouldBe(EventTypes.RECORDING_UPLOADED);
        var marker = await CreatedPhoneRecordingAsync("k3-marker");
        (await Outlet.NextForAsync(marker)).Type.ShouldBe(EventTypes.TRANSCRIPT_READY);
        await ShouldHaveNoSummaryOrCleanupAsync(id);
    }

    [Test]
    public async Task Create_WhenTheSwitchIsOff_ShouldAnswer409AndSaveNothing()
    {
        await OfferAsync(false, false, TURBO, TURBO);

        var response = await CreateForServerAsync(Client, "k3-off");

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await response.Content.ReadAsStringAsync()).ShouldContain("server_transcription_off");
        (await CountOfAsync("k3-off")).ShouldBe(0);
    }

    [Test]
    public async Task Create_WhenNothingIsOffered_ShouldAnswer409()
    {
        await OfferAsync(true, false, null);

        (await CreateForServerAsync(Client, "k3-none")).StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }

    [Test]
    public async Task Create_WithAModelThatIsNotOffered_ShouldUseTheDefaultAndSayWhy()
    {
        await OfferAsync(true, false, TURBO, TURBO);

        var id = await CreatedForServerAsync("k3-unoffered", COHERE);

        var row = await RowAsync(id);
        row.TranscribeModel.ShouldBe(TURBO);
        row.TranscribeModelNote.ShouldBe("Your server's default model is used because the one you picked is no longer offered.");
        (await TranscriptionOfAsync(Client, id))["modelNote"]!.GetValue<string>().ShouldBe(row.TranscribeModelNote);
    }

    [Test]
    public async Task Create_WithACloudModelWhileCloudIsOff_ShouldUseTheDefault()
    {
        await OfferAsync(true, false, TURBO, TURBO, CloudRef);

        var id = await CreatedForServerAsync("k3-cloud-off", CloudRef);

        var row = await RowAsync(id);
        row.TranscribeModel.ShouldBe(TURBO);
        row.TranscribeModelNote.ShouldNotBeNull().ShouldContain("cloud speech models are turned off");
    }

    [Test]
    public async Task Create_WithACloudModelThePersonAgreedTo_ShouldKeepIt()
    {
        await ConsentAsync();
        await OfferAsync(true, true, TURBO, TURBO, CloudRef);

        var id = await CreatedForServerAsync("k3-cloud-on", CloudRef);

        (await RowAsync(id)).TranscribeModel.ShouldBe(CloudRef);
    }

    [Test]
    public async Task Create_WithACloudModelBeforeAgreeingToItsProvider_ShouldUseTheDefaultAndSayWhy()
    {
        await OfferAsync(true, true, TURBO, TURBO, CloudRef);

        var id = await CreatedForServerAsync("k3-no-consent", CloudRef);

        var row = await RowAsync(id);
        row.TranscribeModel.ShouldBe(TURBO);
        row.TranscribeModelNote.ShouldNotBeNull().ShouldContain("haven't agreed");
    }

    [Test]
    public async Task Create_WhenOnlyACloudModelIsOfferedAndThePersonDidNotAgree_ShouldAnswer409()
    {
        await OfferAsync(true, true, CloudRef, CloudRef);

        (await CreateForServerAsync(Client, "k3-only-cloud", CloudRef)).StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }

    [Test]
    public async Task Create_WhenTheDefaultIsCloudAndCloudIsOff_ShouldUseALocalModel()
    {
        await OfferAsync(true, false, CloudRef, CloudRef, TURBO);

        var id = await CreatedForServerAsync("k3-cloud-default", COHERE);

        (await RowAsync(id)).TranscribeModel.ShouldBe(TURBO);
    }

    [TestCase("not-a-ref")]
    [TestCase("local/")]
    [TestCase("cloud/abc/model")]
    public async Task Create_WithAModelThatIsNotASpeechModelRef_ShouldAnswer400(string model)
    {
        await OfferAsync(true, false, TURBO, TURBO);

        var response = await CreateForServerAsync(Client, "k3-bad-ref", model);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).ShouldContain("transcribeOn.model");
    }

    [Test]
    public async Task PutAudio_OnAWaitingRecording_ShouldQueueItAndQueueNoSpeakers()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await CreatedForServerAsync("k3-audio");
        Clock.Advance(TimeSpan.FromMinutes(1));

        (await PutAudioAsync(Client, id, new byte[2048])).EnsureSuccessStatusCode();

        var row = await RowAsync(id);
        row.TranscribeState.ShouldBe(TranscribeState.Queued);
        row.TranscribeQueuedAt.ShouldBe(Clock.GetUtcNow());
        row.SpeakersState.ShouldBe(SpeakersState.None);
        Diarizer.Calls.ShouldNotContain(c => c.AudioPath.Contains(id.ToString("N")));
    }

    // A second upload of the same audio that ends after the runner took the job.
    [Test]
    public async Task PutAudio_ThatEndsAfterTheRunnerTookTheJob_ShouldLeaveTheRunAlone()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await CreatedForServerAsync("k3-audio-late");
        var slow = new GatedStream(new byte[2048]);
        using var content = new StreamContent(slow);
        content.Headers.ContentType = new("audio/mp4");
        var late = Client.PutAsync($"/api/recordings/{id}/audio", content);
        await slow.Reading;
        (await PutAudioAsync(Client, id, new byte[2048])).EnsureSuccessStatusCode();
        await ChangeDbAsync(async db =>
        {
            var row = await db.Recordings.SingleAsync(r => r.Id == id);
            row.TranscribeState = TranscribeState.Running;
            row.TranscribeClaimedBy = "instance-1";
        });

        slow.Open();
        (await late).EnsureSuccessStatusCode();

        var after = await RowAsync(id);
        (after.TranscribeState, after.TranscribeClaimedBy).ShouldBe((TranscribeState.Running, "instance-1"));
    }

    [Test]
    public async Task Create_WithTranscribeOnSomewhereElse_ShouldAnswer400()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var request = new CreateRecordingRequest(
            "mic", "Phone mic", "k3-where", "Planning", Clock.GetUtcNow(), 60_000, "Phone", null, null, [], TranscribeOn: new TranscribeOnInput("phone", TURBO));

        (await Client.PostAsJsonAsync("/api/recordings", request)).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task PutAudio_AgainOnAFailedServerRecording_ShouldQueueNoSpeakers()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await QueuedForServerAsync("k3-audio-again");
        await SetTranscribeAsync(id, TranscribeState.Failed);

        (await PutAudioAsync(Client, id, new byte[2048])).EnsureSuccessStatusCode();

        (await RowAsync(id)).SpeakersState.ShouldBe(SpeakersState.None);
        (await RowAsync(id)).TranscribeState.ShouldBe(TranscribeState.Failed);
    }

    [Test]
    public async Task PutAudio_OnAPhoneRecording_ShouldStillQueueSpeakers()
    {
        var id = await CreatedPhoneRecordingAsync("k3-phone-audio");

        (await PutAudioAsync(Client, id, new byte[2048])).EnsureSuccessStatusCode();

        (await RowAsync(id)).TranscribeState.ShouldBe(TranscribeState.None);
        (await ReadSpeakersAsync(id)).State.ShouldNotBe(SpeakersState.None);
    }

    // The start-up sweep queues recordings that have audio and were never looked at. A recording the server has yet to transcribe
    // is not one of them, whatever step it is at.
    [TestCase(TranscribeState.WaitingAudio)]
    [TestCase(TranscribeState.Queued)]
    [TestCase(TranscribeState.Running)]
    [TestCase(TranscribeState.Failed)]
    public async Task Startup_WhenARecordingWaitsForTheServer_ShouldQueueNoSpeakers(TranscribeState state)
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var control = await CreatedPhoneRecordingAsync($"k3-sweep-control-{state}");
        (await PutAudioAsync(Client, control, new byte[2048])).EnsureSuccessStatusCode();
        (await WaitForSpeakersAsync(control, SpeakersState.Done)).ShouldBe(SpeakersState.Done);
        await ChangeDbAsync(async db => (await db.Recordings.SingleAsync(r => r.Id == control)).SpeakersState = SpeakersState.None);
        var waiting = await QueuedForServerAsync($"k3-sweep-server-{state}");
        await SetTranscribeAsync(waiting, state);

        using var restarted = new RestartedApp(this);

        // The sweep is one statement, so the control being picked up means the sweep has run.
        (await WaitForSpeakersAsync(control, SpeakersState.Done)).ShouldBe(SpeakersState.Done);
        (await ReadSpeakersAsync(waiting)).State.ShouldBe(SpeakersState.None);
        restarted.Diarizer.Calls.ShouldNotContain(c => c.AudioPath.Contains(waiting.ToString("N")));
    }

    [Test]
    public async Task Startup_WhenTheServerIsDone_ShouldQueueSpeakersLikeAnyRecordingWithAudio()
    {
        await OfferAsync(true, false, TURBO, TURBO);
        var id = await QueuedForServerAsync("k3-sweep-done");
        await SetTranscribeAsync(id, TranscribeState.Done);

        using var restarted = new RestartedApp(this);

        (await WaitForSpeakersAsync(id, SpeakersState.Done)).ShouldBe(SpeakersState.Done);
    }

    private async Task<Guid> CreatedPhoneRecordingAsync(string key)
    {
        var response = await Client.PostAsJsonAsync("/api/recordings", NewRequest(key));
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<ScribeWorks.WebApi.Features.Recordings.Contracts.CreateRecordingResponse>())!.Id;
    }

    private async Task<int> CountOfAsync(string externalId)
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Recordings.CountAsync(r => r.ExternalId == externalId);
    }

    private async Task ShouldHaveNoSummaryOrCleanupAsync(Guid id)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.Summaries.CountAsync(s => s.RecordingId == id)).ShouldBe(0);
        (await db.CleanTranscripts.CountAsync(c => c.RecordingId == id)).ShouldBe(0);
    }

    private async Task<SpeakersState> WaitForSpeakersAsync(Guid id, SpeakersState state)
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        using var ticks = new PeriodicTimer(TimeSpan.FromMilliseconds(20));
        try
        {
            while ((await ReadSpeakersAsync(id)).State != state)
            {
                await ticks.WaitForNextTickAsync(deadline.Token);
            }
        }
        catch (OperationCanceledException)
        {
            // Out of time: the assertion says where it stayed.
        }

        return (await ReadSpeakersAsync(id)).State;
    }

    // The same database and blobs under a second app, as after a restart, with its own diarizer.
    private sealed class RestartedApp : IDisposable
    {
        private readonly Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactory<ApiMarker> _factory;

        public RestartedApp(CreateForServerTests test)
        {
            Diarizer = new ScribeWorks.WebApi.Tests.Speakers.FakeSpeakerDiarizer();
            Diarizer.Script(new SpeakerTurn(0, 4000, 0));
            var results = new ScribeWorks.WebApi.Tests.Speakers.FakeSpeakerResults();
            _factory = TestAppFactory.Create(test.DbPath, ADMIN_EMAIL, test.Clock, test.ExtraConfig, null, services =>
            {
                services.AddSingleton<ISpeakerDiarizer>(Diarizer);
                services.AddSingleton<ISpeakerResults>(results);
            });
            _ = _factory.Services;
        }

        public ScribeWorks.WebApi.Tests.Speakers.FakeSpeakerDiarizer Diarizer { get; }

        public void Dispose() => _factory.Dispose();
    }
}
