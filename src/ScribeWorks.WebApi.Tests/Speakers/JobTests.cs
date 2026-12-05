using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers;

// Queueing and running: audio arrives, a job runs, the state lives on the recording, and a restart picks up what was left.
[TestFixture]
public class JobTests : SpeakerJobsFixture
{
    private static readonly SpeakerTurn[] Turns = [new(0, 4000, 0), new(4000, 9800, 1)];

    [Test]
    public async Task PutAudio_ThenJobRuns_ShouldReachDoneAndHandTheTurnsToResults()
    {
        Diarizer.Script(Turns);

        var id = await CreateWithAudioAsync("job-done");

        var read = await WaitForStateAsync(id, SpeakersState.Done);
        read.FoundAt.ShouldBe(Clock.GetUtcNow());
        read.Engine.ShouldBe("fake-diarizer");
        read.Error.ShouldBeNull();
        var call = Results.Calls.Single(c => c.RecordingId == id);
        call.Turns.ShouldBe(Turns);
        call.KeepFixes.ShouldBeFalse();
        CallsFor(id).ShouldHaveSingleItem().ExpectedSpeakers.ShouldBeNull();
    }

    [Test]
    public async Task PutAudio_WhileRunning_ShouldShowRunningAndProgress()
    {
        Diarizer.ScriptProgress(25, 40);
        Diarizer.Hold();

        var id = await CreateWithAudioAsync("job-running");
        await WaitUntilHeldAsync();
        await WaitForAsync(id, r => r is { State: SpeakersState.Running, Progress: 40 });

        var speakers = await SpeakersViewOfAsync(id);
        speakers["state"]!.GetValue<string>().ShouldBe("running");
        speakers["progressPct"]!.GetValue<int>().ShouldBe(40);
        Diarizer.Release();
        await WaitForStateAsync(id, SpeakersState.Done);
    }

    [Test]
    public async Task Job_WhenDiarizerThrowsDiarizationException_ShouldBeFailedWithItsMessage()
    {
        Diarizer.ScriptFailure("The audio is too short to tell voices apart.");

        var id = await CreateWithAudioAsync("job-failed");

        var read = await WaitForStateAsync(id, SpeakersState.Failed);
        read.Error.ShouldBe("The audio is too short to tell voices apart.");
        Results.Calls.ShouldNotContain(c => c.RecordingId == id);
    }

    [Test]
    public async Task Job_WhenTheRecordingWasDeleted_ShouldSkipIt()
    {
        Diarizer.Hold();
        var first = await CreateWithAudioAsync("job-deleted-first");
        await WaitUntilHeldAsync();
        var second = await CreateWithAudioAsync("job-deleted-second");
        (await Client.DeleteAsync($"/api/recordings/{second}")).EnsureSuccessStatusCode();

        Diarizer.Release();
        await WaitForStateAsync(first, SpeakersState.Done);

        // Nothing is left to wait for after the first run, so give the runner its turn by queueing a third.
        var third = await CreateWithAudioAsync("job-deleted-third");
        await WaitForStateAsync(third, SpeakersState.Done);
        CallsFor(second).ShouldBeEmpty();
        (await ReadSpeakersAsync(second)).State.ShouldBe(SpeakersState.Queued);
    }

    [Test]
    public async Task Startup_WhenARunWasLeftRunningOrQueued_ShouldRunItAgain()
    {
        var running = await CreateSettledAsync("startup-running");
        var queued = await CreateSettledAsync("startup-queued");
        await SetStateAsync(running, SpeakersState.Running, 40);
        await SetStateAsync(queued, SpeakersState.Queued);

        using var restarted = new RestartedApp(this);

        await WaitForStateAsync(running, SpeakersState.Done);
        await WaitForStateAsync(queued, SpeakersState.Done);
        restarted.Results.Calls.Select(c => c.RecordingId).ShouldBe([running, queued], ignoreOrder: true);
    }

    [Test]
    public async Task Startup_WhenRecordingsHaveAudioAndStateNone_ShouldQueueThemNewestFirst()
    {
        var oldest = await CreateSettledAsync("startup-none-1");
        Clock.Advance(TimeSpan.FromMinutes(1));
        var middle = await CreateSettledAsync("startup-none-2");
        Clock.Advance(TimeSpan.FromMinutes(1));
        var newest = await CreateSettledAsync("startup-none-3");
        var noAudio = await CreateAsync(Client, NewRequest("startup-none-no-audio"));
        foreach (var id in new[] { oldest, middle, newest })
        {
            await SetStateAsync(id, SpeakersState.None);
        }

        using var restarted = new RestartedApp(this);

        await WaitForStateAsync(oldest, SpeakersState.Done);
        await WaitForStateAsync(middle, SpeakersState.Done);
        await WaitForStateAsync(newest, SpeakersState.Done);
        restarted.Results.Calls.Select(c => c.RecordingId).ShouldBe([newest, middle, oldest]);
        (await ReadSpeakersAsync(noAudio)).State.ShouldBe(SpeakersState.None);
    }

    // The same database and blobs under a second app, as after a restart, with its own fakes.
    private sealed class RestartedApp : IDisposable
    {
        private readonly Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactory<ApiMarker> _factory;

        public RestartedApp(JobTests test)
        {
            var diarizer = new FakeSpeakerDiarizer();
            diarizer.Script(Turns);
            Results = new FakeSpeakerResults();
            _factory = TestAppFactory.Create(test.DbPath, ADMIN_EMAIL, test.Clock, test.ExtraConfig, null, services =>
            {
                services.AddSingleton<ISpeakerDiarizer>(diarizer);
                services.AddSingleton<ISpeakerResults>(Results);
            });
            _ = _factory.Services;
        }

        public FakeSpeakerResults Results { get; }

        public void Dispose() => _factory.Dispose();
    }
}
