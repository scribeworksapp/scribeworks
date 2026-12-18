using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Transcription;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Features.Transcription.Usage;
using ScribeWorks.WebApi.Tests.Transcription.Fakes;

namespace ScribeWorks.WebApi.Tests.Transcription.Jobs;

// What a server run keeps of the recording, and what happens when a step after the lines fails or the apply is refused.
[TestFixture]
public class TranscriptionJobFollowUpTests : JobsFixture
{
    private readonly ThrowingUsageLog _usage = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.Replace(ServiceDescriptor.Singleton<ITranscriptionUsageLog>(_usage));
    };

    [SetUp]
    public void ResetUsage() => _usage.Reset();

    [Test]
    public async Task ServerRun_ShouldKeepThePhoneNameAndTheLanguageSpansAndPassThemToTheEngine()
    {
        RecordingLanguageSpan[] spans = [new(0, ["en", "de"]), new(60_000, ["fr"])];
        var id = await SeedAsync(languages: spans);

        Wake();

        var done = await WaitForAsync(id, r => r.TranscribeState == TranscribeState.Done);
        done.PhoneName.ShouldBe("Pixel 9");
        done.Languages.ShouldNotBeNull().Select(s => (s.FromMs, string.Join(',', s.Codes))).ShouldBe([(0L, "en,de"), (60_000L, "fr")]);
        FileRuns.Calls.Single().Languages.ShouldNotBeNull().Select(s => (s.FromMs, string.Join(',', s.Codes))).ShouldBe([(0L, "en,de"), (60_000L, "fr")]);
        var request = Apply.Requests.Single();
        (request.PhoneName, request.Speakers).ShouldBe(("Pixel 9", null));
    }

    [Test]
    public async Task ServerRun_OnARecordingWithNoSpans_ShouldTellTheEngineNoSpans()
    {
        var id = await SeedAsync();

        Wake();

        await WaitForAsync(id, r => r.TranscribeState == TranscribeState.Done);
        FileRuns.Calls.Single().Languages.ShouldBeNull();
    }

    [Test]
    public async Task UsageLogThrows_ShouldStillBeDoneAndAnnounceAndQueueSpeakers()
    {
        _usage.Throw = true;
        var id = await SeedAsync(noLines: true);
        var speakerRunsBefore = Diarizer.Calls.Count;

        Wake();

        await WaitForAsync(id, r => r.TranscribeState == TranscribeState.Done);
        await WaitAsync(async () => (await ReadSpeakersAsync(id)).State == SpeakersState.Done);
        Diarizer.Calls.Count.ShouldBe(speakerRunsBefore + 1);
        Jobs.Events.Count(e => e.Type == EventTypes.TRANSCRIPT_READY).ShouldBe(1);
        _usage.Attempts.ShouldBe(1);
    }

    [Test]
    public async Task CompleteRefusedAfterAFirstApply_ShouldGiveExactlyOneTranscriptReadyAcrossBothRuns()
    {
        var id = await SeedAsync(noLines: true);
        // The row is taken over right after the lines are applied, with a lease that has run out: the first run's state write is
        // refused and the job is claimed again.
        Apply.AfterNextApply(async recording => await QueryAsync(async db =>
        {
            await db.Recordings.Where(r => r.Id == recording.Id).ExecuteUpdateAsync(set => set
                .SetProperty(r => r.TranscribeClaimedBy, "dead-instance")
                .SetProperty(r => r.TranscribeLeaseUntil, Clock.GetUtcNow().AddMinutes(-1)));
            return true;
        }));

        Wake();

        await WaitAsync(async () => FileRuns.Calls.Count == 2 && (await ReadAsync(id)).TranscribeState == TranscribeState.Done);
        Jobs.Events.Count(e => e.Type == EventTypes.TRANSCRIPT_READY).ShouldBe(1);
    }

    [Test]
    public async Task ApplyRefusedAsBusy_ThenFree_ShouldKeepTheResultAndApplyOnceWithOneEngineRun()
    {
        var id = await SeedAsync();
        Apply.RefuseAsBusy(2);

        Wake();

        await WaitAsync(() => Task.FromResult(Apply.Attempts == 1));
        (await ReadAsync(id)).TranscribeState.ShouldBe(TranscribeState.Running);
        Clock.Advance(TimeSpan.FromSeconds(10));
        await WaitAsync(() => Task.FromResult(Apply.Attempts == 2));
        Clock.Advance(TimeSpan.FromSeconds(10));

        var done = await WaitForAsync(id, r => r.TranscribeState == TranscribeState.Done);
        done.TranscribeAttempts.ShouldBe(0);
        FileRuns.Calls.Count.ShouldBe(1);
        Apply.Requests.Count.ShouldBe(1);
    }

    [Test]
    public async Task WaitingToApply_ShouldNotHoldTheHeavyGateAndShouldKeepRenewingTheLease()
    {
        var id = await SeedAsync();
        Apply.RefuseAsBusy(int.MaxValue);

        Wake();

        await WaitAsync(() => Task.FromResult(Apply.Attempts == 1));
        var gate = Factory.Services.GetRequiredService<HeavyJobGate>();
        using (await Within.SecondsAsync(gate.EnterAsync(CancellationToken.None)))
        {
            // A queued speakers job could run now.
        }

        var lease = (await ReadAsync(id)).TranscribeLeaseUntil!.Value;
        Clock.Advance(TimeSpan.FromSeconds(40));
        await WaitForAsync(id, r => r.TranscribeLeaseUntil > lease);
        Apply.RefuseAsBusy(0);
        Clock.Advance(TimeSpan.FromSeconds(10));
        await WaitForAsync(id, r => r.TranscribeState == TranscribeState.Done);
        FileRuns.Calls.Count.ShouldBe(1);
    }

    [Test]
    public async Task ApplyBusyForTooLong_ShouldFailLikeAnyOtherFailureAndRetryOnce()
    {
        var id = await SeedAsync();
        Apply.RefuseAsBusy(int.MaxValue);

        Wake();

        await WaitAsync(() => Task.FromResult(Apply.Attempts == 1));
        var seen = 1;
        while (seen < 100)
        {
            Clock.Advance(TimeSpan.FromSeconds(10));
            await WaitAsync(async () => Apply.Attempts > seen || (await ReadAsync(id)).TranscribeState != TranscribeState.Running);
            if ((await ReadAsync(id)).TranscribeState != TranscribeState.Running)
            {
                break;
            }

            seen = Apply.Attempts;
        }

        var row = await ReadAsync(id);
        (row.TranscribeState, row.TranscribeAttempts).ShouldBe((TranscribeState.Queued, 1));
        seen.ShouldBeInRange(59, 62);
        (await QueryAsync(db => db.LlmCalls.CountAsync(c => c.RecordingId == id))).ShouldBe(0);
    }

    private sealed class ThrowingUsageLog : ITranscriptionUsageLog
    {
        private int _attempts;

        public bool Throw { get; set; }

        public int Attempts => Volatile.Read(ref _attempts);

        public void Reset()
        {
            Throw = false;
            Interlocked.Exchange(ref _attempts, 0);
        }

        public Task RecordAsync(Guid recordingId, Guid ownerId, SpeechModelRef model, SpeechUsage usage, CancellationToken cancellationToken)
        {
            Interlocked.Increment(ref _attempts);
            return Throw ? throw new InvalidOperationException("usage store is down") : Task.CompletedTask;
        }
    }
}
