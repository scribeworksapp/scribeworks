using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Transcription.Data;

namespace ScribeWorks.WebApi.Tests.Transcription.Admin;

// The figures strip and the instances label, counted from rows the tests plant.
[TestFixture]
public class LocalAdminStatsTests : LocalAdminFixture
{
    private Task SetStateAsync(Guid id, TranscribeState state, string? claimedBy = null, DateTimeOffset? lease = null) => ChangeDbAsync(async db =>
    {
        var recording = await db.Recordings.SingleAsync(r => r.Id == id);
        recording.TranscribeState = state;
        recording.TranscribeClaimedBy = claimedBy;
        recording.TranscribeLeaseUntil = lease;
    });

    private Task AddFinishedRunAsync(Guid recordingId, long audioMs, long runMs, TimeSpan ago) => ChangeDbAsync(db =>
    {
        var at = Clock.GetUtcNow() - ago;
        db.LlmCalls.Add(new LlmCall
        {
            Id = Guid.NewGuid(),
            RunId = Guid.NewGuid(),
            RecordingId = recordingId,
            Task = LlmTask.Transcription,
            Kind = LlmCallKind.Run,
            ProviderId = TranscriptionUsage.SERVER_PROVIDER_ID,
            ModelId = "local/" + TURBO,
            ProviderName = "This server",
            ModelLabel = "Whisper",
            Where = ModelWhere.Local,
            AudioMs = audioMs,
            At = at,
        });
        db.TranscriptionRuns.Add(new TranscriptionRun
        {
            Id = Guid.NewGuid(),
            RecordingId = recordingId,
            CreatedAt = at,
            Source = TranscriptionRunSource.Server,
            TranscribingMs = runMs,
        });
        return Task.CompletedTask;
    });

    [Test]
    public async Task Stats_WhenNothingRan_ShouldBeZeroWithNoWeekLabel()
    {
        var stats = (await PageAsync()).Stats;

        (stats.Running, stats.Waiting, stats.Failed).ShouldBe((0, 0, 0));
        stats.Last7DaysLabel.ShouldBeNull();
    }

    [Test]
    public async Task Stats_WhenRecordingsAreInEachState_ShouldCountThem()
    {
        var running = await NewRecordingAsync("stats-running");
        var queuedA = await NewRecordingAsync("stats-queued-a");
        var queuedB = await NewRecordingAsync("stats-queued-b");
        var failed = await NewRecordingAsync("stats-failed");
        var done = await NewRecordingAsync("stats-done");
        var waitingAudio = await NewRecordingAsync("stats-waiting-audio");
        var deleted = await NewRecordingAsync("stats-deleted");
        await SetStateAsync(running, TranscribeState.Running);
        await SetStateAsync(queuedA, TranscribeState.Queued);
        await SetStateAsync(queuedB, TranscribeState.Queued);
        await SetStateAsync(failed, TranscribeState.Failed);
        await SetStateAsync(done, TranscribeState.Done);
        await SetStateAsync(waitingAudio, TranscribeState.WaitingAudio);
        await SetStateAsync(deleted, TranscribeState.Queued);
        await ChangeDbAsync(async db => (await db.Recordings.SingleAsync(r => r.Id == deleted)).DeletedAt = Clock.GetUtcNow());

        var stats = (await PageAsync()).Stats;

        (stats.Running, stats.Waiting, stats.Failed).ShouldBe((1, 2, 1));
    }

    [Test]
    public async Task Stats_WhenRunsFinishedThisWeek_ShouldCountThemAndSayHowMuchFasterThanRealTime()
    {
        var a = await NewRecordingAsync("stats-week-a");
        var b = await NewRecordingAsync("stats-week-b");
        var old = await NewRecordingAsync("stats-week-old");
        // 60 min of audio in 5 min and 30 min in 5 min: 90 min in 10 min is 9× faster.
        await AddFinishedRunAsync(a, 3_600_000, 300_000, TimeSpan.FromDays(1));
        await AddFinishedRunAsync(b, 1_800_000, 300_000, TimeSpan.FromDays(6));
        await AddFinishedRunAsync(old, 3_600_000, 3_600_000, TimeSpan.FromDays(8));

        (await PageAsync()).Stats.Last7DaysLabel.ShouldBe("2 recordings, on average 9× faster than they are long");
    }

    [Test]
    public async Task Stats_WhenRunsAreSlowerThanRealTime_ShouldSaySlower()
    {
        await AddFinishedRunAsync(await NewRecordingAsync("stats-slow"), 600_000, 1_200_000, TimeSpan.FromHours(1));

        (await PageAsync()).Stats.Last7DaysLabel.ShouldBe("1 recording, on average 2× slower than they are long");
    }

    [Test]
    public async Task Instances_WhenTwoClaimedInTheLastDay_ShouldSayHowMany()
    {
        var a = await NewRecordingAsync("instances-a");
        var b = await NewRecordingAsync("instances-b");
        var c = await NewRecordingAsync("instances-c");
        var now = Clock.GetUtcNow();
        await SetStateAsync(a, TranscribeState.Done, "instance-one", now.AddMinutes(-30));
        await SetStateAsync(b, TranscribeState.Done, "instance-two", now.AddHours(-23));
        // Seen two days ago: no longer counted.
        await SetStateAsync(c, TranscribeState.Done, "instance-three", now.AddDays(-2));

        var page = await PageAsync();
        page.InstancesLabel.ShouldBe("2 instances");
        page.StorageNote.ShouldBe("Each instance keeps its own models. Add an S3 connection to share them between instances.");
    }

    [Test]
    public async Task Instances_WhenOnlyOneClaimedRecently_ShouldBeNull()
    {
        var a = await NewRecordingAsync("instances-solo-a");
        var b = await NewRecordingAsync("instances-solo-b");
        await SetStateAsync(a, TranscribeState.Done, "instance-one", Clock.GetUtcNow().AddMinutes(-5));
        await SetStateAsync(b, TranscribeState.Done, "instance-one", Clock.GetUtcNow().AddMinutes(-10));

        (await PageAsync()).InstancesLabel.ShouldBeNull();
    }
}
