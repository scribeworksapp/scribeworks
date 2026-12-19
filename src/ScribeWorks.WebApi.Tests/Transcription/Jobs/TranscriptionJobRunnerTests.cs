using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Transcription;
using ScribeWorks.WebApi.Features.Transcription.Cutting;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Features.Transcription.Run;
using ScribeWorks.WebApi.Features.Transcription.Usage;
using ScribeWorks.WebApi.Features.Transcription.Jobs;
using ScribeWorks.WebApi.Tests.Transcription.Fakes;

namespace ScribeWorks.WebApi.Tests.Transcription.Jobs;

// The runner end to end on the fakes: claim, run under the heavy gate, apply as a Server run, usage, events, speakers, retry.
[TestFixture]
public class TranscriptionJobRunnerTests : JobsFixture
{
    [Test]
    public async Task Queued_ShouldRunApplyTheLinesAndFinishAsAFirstTranscript()
    {
        var id = await SeedAsync(noLines: true);
        FileRuns.ScriptProgress(10, 55);
        var speakerRunsBefore = Diarizer.Calls.Count;

        Wake();

        var done = await WaitForAsync(id, r => r.TranscribeState == TranscribeState.Done);
        done.TranscribeProgress.ShouldBe(100);
        done.TranscribeClaimedBy.ShouldNotBeNull();
        done.TranscribeAttempts.ShouldBe(0);
        FileRuns.Calls.Single().Model.ToString().ShouldBe(MODEL);
        var lines = await QueryAsync(db => db.RecordingSegments.Where(s => s.RecordingId == id).Select(s => s.Text).ToListAsync());
        lines.ShouldBe(["fake transcript"]);
        (await QueryAsync(db => db.TranscriptionRuns.Where(r => r.RecordingId == id).Select(r => r.Source).ToListAsync())).ShouldContain(TranscriptionRunSource.Server);
        Jobs.Summaries.Select(j => j.RecordingId).ShouldBe([id]);
        Jobs.Cleanups.Select(j => j.RecordingId).ShouldBe([id]);
        Jobs.Events.Where(e => e.Type == EventTypes.TRANSCRIPT_READY).Select(e => e.RecordingId).ShouldBe([id]);
        await WaitAsync(async () => (await ReadSpeakersAsync(id)).State == SpeakersState.Done);
        Diarizer.Calls.Count.ShouldBe(speakerRunsBefore + 1);
        var call = (await QueryAsync(db => db.LlmCalls.Where(c => c.RecordingId == id).ToListAsync())).Single();
        (call.Task, call.Kind, call.AudioMs, call.InputTokens, call.OutputTokens).ShouldBe((LlmTask.Transcription, LlmCallKind.Run, 10_000L, 0, 0));
        (call.ProviderId, call.ProviderName, call.Where, call.CostSource).ShouldBe((TranscriptionUsage.SERVER_PROVIDER_ID, "This server", ModelWhere.Local, CostSource.Free));
        call.UserId.ShouldBe(done.UserId);
    }

    [Test]
    public async Task SecondServerRun_OnARecordingThatHasLines_ShouldNotRaiseTranscriptReadyAgain()
    {
        var id = await SeedAsync();

        Wake();

        await WaitForAsync(id, r => r.TranscribeState == TranscribeState.Done);
        Jobs.Events.ShouldNotContain(e => e.Type == EventTypes.TRANSCRIPT_READY);
        await AssertUsageRowsAsync(1, id);
    }

    [Test]
    public async Task FailsOnceThenSucceeds_ShouldBeDoneWithOneAttempt()
    {
        var id = await SeedAsync();
        FileRuns.ScriptFailure(new TranscriptionFailedException("the audio could not be read", retryable: true));

        Wake();

        var requeued = await WaitForAsync(id, r => r is { TranscribeState: TranscribeState.Queued, TranscribeAttempts: 1 });
        requeued.TranscribeClaimedBy.ShouldBeNull();
        requeued.TranscribeQueuedAt.ShouldBe(Clock.GetUtcNow().AddSeconds(30));
        FileRuns.Script(new FileTranscript([new SegmentLine(0, 10_000, "second try", "en")], "en", "fake-local", new SpeechUsage(10_000, null, CostSource.Free), 1_000));
        Clock.Advance(TimeSpan.FromSeconds(31));

        var done = await WaitForAsync(id, r => r.TranscribeState == TranscribeState.Done);
        done.TranscribeAttempts.ShouldBe(1);
        FileRuns.Calls.Count.ShouldBe(2);
        await AssertUsageRowsAsync(1, id);
    }

    [Test]
    public async Task FailsTwice_ShouldBeFailedWithTheReasonAndNoLinesOrUsage()
    {
        var id = await SeedAsync(noLines: true);
        FileRuns.ScriptFailure(new TranscriptionFailedException("the audio could not be read", retryable: true));

        Wake();

        await WaitForAsync(id, r => r is { TranscribeState: TranscribeState.Queued, TranscribeAttempts: 1 });
        Clock.Advance(TimeSpan.FromSeconds(31));

        var failed = await WaitForAsync(id, r => r.TranscribeState == TranscribeState.Failed);
        failed.TranscribeError.ShouldBe("The server couldn't transcribe this: the audio could not be read");
        failed.TranscribeAttempts.ShouldBe(2);
        (await QueryAsync(db => db.RecordingSegments.CountAsync(s => s.RecordingId == id))).ShouldBe(0);
        (await QueryAsync(db => db.LlmCalls.CountAsync(c => c.RecordingId == id))).ShouldBe(0);
        Jobs.Events.ShouldNotContain(e => e.Type == EventTypes.TRANSCRIPT_READY);
        (await ReadSpeakersAsync(id)).State.ShouldBe(SpeakersState.None);
    }

    [Test]
    public async Task NotRetryable_ShouldFailAtOnce()
    {
        var id = await SeedAsync();
        FileRuns.ScriptFailure(new TranscriptionFailedException("this audio has no speech", retryable: false));

        Wake();

        var failed = await WaitForAsync(id, r => r.TranscribeState == TranscribeState.Failed);
        failed.TranscribeAttempts.ShouldBe(1);
        FileRuns.Calls.Count.ShouldBe(1);
    }

    [TestCase(false, TranscriptionJobRunner.GENERIC_REASON)]
    [TestCase(true, TranscriptionJobRunner.UNAVAILABLE_REASON)]
    public async Task AnyOtherException_ShouldRetryOnceAndThenFailWithoutItsDetail(bool modelUnavailable, string reason)
    {
        const string DETAIL = "secret detail that must not reach the person";
        var id = await SeedAsync();
        FileRuns.ScriptFailure(modelUnavailable ? new SpeechModelUnavailableException(DETAIL) : new InvalidOperationException(DETAIL));

        Wake();

        await WaitForAsync(id, r => r is { TranscribeState: TranscribeState.Queued, TranscribeAttempts: 1 });
        Clock.Advance(TimeSpan.FromSeconds(31));

        var failed = await WaitForAsync(id, r => r.TranscribeState == TranscribeState.Failed);
        failed.TranscribeError.ShouldBe(TranscriptionJobRunner.FAILURE_PREFIX + reason);
    }

    [Test]
    public async Task LanguagesThatCannotBeRead_ShouldEndAsFailedInsteadOfComingBackForEver()
    {
        var id = await SeedAsync();
        await QueryAsync(db => db.Database.ExecuteSqlAsync($"""UPDATE "Recordings" SET "Languages" = '"not a list"' WHERE "Id" = {id}"""));

        Wake();

        await AdvanceUntilAsync(TimeSpan.FromSeconds(10), () => QueryAsync(db => db.Recordings.AnyAsync(r => r.Id == id && r.TranscribeState == TranscribeState.Failed)));
        FileRuns.Calls.ShouldBeEmpty();
    }

    [Test]
    public async Task RunningWithNoLease_ShouldNotBeOfferedAsTheClaimWouldRefuseIt()
    {
        var id = await SeedAsync(TranscribeState.Running, claimedBy: "someone");
        var store = Factory.Services.GetRequiredService<TranscriptionJobStore>();

        (await store.NextAsync(CancellationToken.None)).Due.ShouldBeNull();
        (await store.ClaimAsync(id, "me", CancellationToken.None)).ShouldBeFalse();
    }

    [Test]
    public async Task Progress_ShouldReachTheOwnerEveryTenPercentAndTheAdminsOnStateChangesOnly()
    {
        var id = await SeedAsync();
        Live.Clear();
        FileRuns.ScriptProgress(3, 9, 12, 15, 31);

        Wake();

        await WaitForAsync(id, r => r.TranscribeState == TranscribeState.Done);
        await WaitAsync(() => Task.FromResult(Live.ToAdmins.OfType<TranscriptionChanged>().Count() >= 2));
        Live.ToAdmins.OfType<TranscriptionChanged>().Count().ShouldBe(2);
        Live.Sent.ShouldContain(e => e.Event == new RecordingChanged(id));
    }

    [Test]
    public async Task CloudRun_ShouldBeLoggedWithTheProviderItsLabelAndTheReportedCost()
    {
        var id = await SeedAsync(TranscribeState.None);
        var owner = (await ReadAsync(id)).UserId;
        var provider = new LlmProvider { Id = Guid.NewGuid(), Name = "Example AI", BaseUrl = "https://ai.example.test", Where = ModelWhere.Cloud };
        var model = SpeechModelRef.Cloud(provider.Id, "vendor/speech-1");
        await QueryAsync(async db =>
        {
            db.LlmProviders.Add(provider);
            db.SpeechModelOffers.Add(new SpeechModelOffer { Ref = model.ToString(), IsCloud = true, ProviderId = provider.Id, ModelId = model.ModelId, Label = "Speech One", AddedAt = Clock.GetUtcNow() });
            return await db.SaveChangesAsync();
        });

        await Factory.Services.GetRequiredService<ITranscriptionUsageLog>().RecordAsync(id, owner, model, new SpeechUsage(60_000, 0.006m, CostSource.Reported), CancellationToken.None);

        var call = (await QueryAsync(db => db.LlmCalls.Where(c => c.RecordingId == id).ToListAsync())).Single();
        (call.ProviderId, call.ProviderName, call.ModelId, call.ModelLabel).ShouldBe((provider.Id, "Example AI", "vendor/speech-1", "Speech One"));
        (call.Where, call.AudioMs, call.CostUsd, call.CostSource).ShouldBe((ModelWhere.Cloud, 60_000L, 0.006m, CostSource.Reported));
    }

    [Test]
    public async Task TwoRunners_ShouldTakeEachRecordingOnce()
    {
        // Its own signal and gate, as another server has: only the database is shared.
        var signal = new TranscriptionSignal();
        using var second = ActivatorUtilities.CreateInstance<TranscriptionJobRunner>(Factory.Services, signal, new HeavyJobGate());
        await second.StartAsync(CancellationToken.None);
        try
        {
            var ids = new List<Guid>();
            for (var i = 0; i < 3; i++)
            {
                ids.Add(await SeedAsync());
            }

            FileRuns.Hold();
            Wake();
            signal.Wake();
            // Both are in a run at the same moment, so both were after the same queue.
            await WaitAsync(() => Task.FromResult(FileRuns.Calls.Count == 2));
            (await QueryAsync(db => db.Recordings
                .Where(r => ids.Contains(r.Id) && r.TranscribeState == TranscribeState.Running)
                .Select(r => r.TranscribeClaimedBy).Distinct().CountAsync())).ShouldBe(2);
            FileRuns.Release();

            foreach (var id in ids)
            {
                await WaitForAsync(id, r => r.TranscribeState == TranscribeState.Done);
            }

            FileRuns.Calls.Count.ShouldBe(3);
            await AssertUsageRowsAsync(3, [.. ids]);
        }
        finally
        {
            await second.StopAsync(CancellationToken.None);
        }
    }

    [Test]
    public async Task Claim_BySeveralInstancesAtOnce_ShouldHaveOneWinner()
    {
        // Not due for an hour, so the runner in the host leaves it alone while the claims race.
        var id = await SeedAsync(dueIn: TimeSpan.FromHours(1));
        var store = Factory.Services.GetRequiredService<TranscriptionJobStore>();

        var results = await Task.WhenAll(Enumerable.Range(0, 8).Select(i => Task.Run(() => store.ClaimAsync(id, $"instance-{i}", CancellationToken.None))));

        results.Count(r => r).ShouldBe(1);
        var row = await ReadAsync(id);
        row.TranscribeState.ShouldBe(TranscribeState.Running);
        row.TranscribeClaimedBy.ShouldStartWith("instance-");
        row.TranscribeLeaseUntil.ShouldBe(Clock.GetUtcNow() + TranscriptionJobStore.LEASE);
    }

    [Test]
    public async Task ExpiredLease_OnAnotherInstance_ShouldBeReclaimedAndFinished()
    {
        var id = await SeedAsync(TranscribeState.Running, claimedBy: "dead-instance", leaseIn: TimeSpan.FromMinutes(-1));

        Wake();

        var done = await WaitForAsync(id, r => r.TranscribeState == TranscribeState.Done);
        done.TranscribeClaimedBy.ShouldNotBeNull();
        FileRuns.Calls.Count.ShouldBe(1);
    }

    [Test]
    public async Task LiveLease_OnAnotherInstance_ShouldBeLeftAlone()
    {
        var id = await SeedAsync(TranscribeState.Running, claimedBy: "busy-instance", leaseIn: TimeSpan.FromMinutes(1));

        var barrier = await SeedAsync();
        Wake();
        // The runner finishing the next recording proves it looked at this one and left it.
        await WaitForAsync(barrier, r => r.TranscribeState == TranscribeState.Done);

        FileRuns.Calls.Count.ShouldBe(1);
        var row = await ReadAsync(id);
        (row.TranscribeState, row.TranscribeClaimedBy).ShouldBe((TranscribeState.Running, "busy-instance"));
    }

    [Test]
    public async Task Run_ShouldHoldTheHeavyGateWhileItRuns()
    {
        var id = await SeedAsync();
        FileRuns.Hold();

        Wake();
        await Within.SecondsAsync(FileRuns.WhenHeld);

        var gate = Factory.Services.GetRequiredService<HeavyJobGate>();
        using var cancel = new CancellationTokenSource();
        var entering = gate.EnterAsync(cancel.Token);
        var first = await Task.WhenAny(entering, Task.Delay(300));
        first.ShouldNotBeSameAs(entering, "a second heavy job got in while the transcription ran");
        FileRuns.Release();
        await WaitForAsync(id, r => r.TranscribeState == TranscribeState.Done);
        using (await Within.SecondsAsync(entering))
        {
            // The gate was released when the run ended.
        }
    }

    [Test]
    public async Task Running_ShouldWriteProgressAndRenewTheLeaseEveryThirtySeconds()
    {
        var id = await SeedAsync();
        FileRuns.ScriptProgress(20, 55);
        FileRuns.Hold();

        Wake();
        await Within.SecondsAsync(FileRuns.WhenHeld);
        var running = await WaitForAsync(id, r => r is { TranscribeState: TranscribeState.Running, TranscribeProgress: 55 });
        var firstLease = running.TranscribeLeaseUntil!.Value;

        Clock.Advance(TimeSpan.FromSeconds(35));

        var renewed = await WaitForAsync(id, r => r.TranscribeLeaseUntil > firstLease);
        renewed.TranscribeLeaseUntil.ShouldBe(Clock.GetUtcNow() + TranscriptionJobStore.LEASE);
        FileRuns.Release();
        await WaitForAsync(id, r => r.TranscribeState == TranscribeState.Done);
    }

    [Test]
    public async Task LeaseTakenOver_WhileRunning_ShouldWriteNothingWhenTheRunEnds()
    {
        var id = await SeedAsync(noLines: true);
        var other = await SeedAsync(dueIn: TimeSpan.FromSeconds(1));
        FileRuns.Hold();

        Wake();
        await Within.SecondsAsync(FileRuns.WhenHeld);
        await TakeOverAsync(id);
        FileRuns.Release();

        await AssertRunnerWroteNothingAsync(id, other);
        (await ReadAsync(id)).TranscribeClaimedBy.ShouldBe("new-owner");
    }

    [Test]
    public async Task LeaseTakenOver_ShouldBeNoticedByTheRenewalAndStopTheRun()
    {
        var id = await SeedAsync(noLines: true);
        var other = await SeedAsync(dueIn: TimeSpan.FromSeconds(1));
        FileRuns.Hold();

        Wake();
        await Within.SecondsAsync(FileRuns.WhenHeld);
        await TakeOverAsync(id);
        // No release: the renewal finds the job is gone and cancels the held run.
        Clock.Advance(TimeSpan.FromSeconds(35));
        await WaitAsync(() => Task.FromResult(FileRuns.Cancelled == 1));

        await AssertRunnerWroteNothingAsync(id, other);
        (await ReadAsync(id)).TranscribeClaimedBy.ShouldBe("new-owner");
    }

    [Test]
    public async Task ProgressAfterATakeover_ShouldBeRefused()
    {
        var id = await SeedAsync();
        FileRuns.Hold();
        Wake();
        await Within.SecondsAsync(FileRuns.WhenHeld);
        await TakeOverAsync(id);
        var store = Factory.Services.GetRequiredService<TranscriptionJobStore>();

        (await store.ProgressAsync(id, "not-the-new-owner", 70, CancellationToken.None)).ShouldBeFalse();
        (await store.CompleteAsync(id, "not-the-new-owner", CancellationToken.None)).ShouldBeFalse();
        (await store.FailAsync(id, "not-the-new-owner", 2, "x", CancellationToken.None)).ShouldBeFalse();
        (await store.RequeueAsync(id, "not-the-new-owner", Clock.GetUtcNow(), CancellationToken.None)).ShouldBeFalse();
        (await store.RenewAsync(id, "not-the-new-owner", CancellationToken.None)).ShouldBeFalse();

        var row = await ReadAsync(id);
        (row.TranscribeState, row.TranscribeClaimedBy, row.TranscribeProgress).ShouldBe((TranscribeState.Running, "new-owner", 0));
        FileRuns.Release();
    }

    // Another instance claims the job after this one's lease ran out.
    private Task TakeOverAsync(Guid id) => QueryAsync(async db =>
    {
        await db.Recordings.Where(r => r.Id == id).ExecuteUpdateAsync(set => set
            .SetProperty(r => r.TranscribeClaimedBy, "new-owner")
            .SetProperty(r => r.TranscribeProgress, 0)
            .SetProperty(r => r.TranscribeLeaseUntil, Clock.GetUtcNow().AddMinutes(2)));
        return true;
    });

    // The runner has moved on (the next recording is done), and the one it lost has none of its writes.
    private async Task AssertRunnerWroteNothingAsync(Guid lost, Guid next)
    {
        FileRuns.Release();
        Clock.Advance(TimeSpan.FromSeconds(2));
        Wake();
        await WaitForAsync(next, r => r.TranscribeState == TranscribeState.Done);
        var row = await ReadAsync(lost);
        (row.TranscribeState, row.TranscribeClaimedBy, row.TranscribeProgress, row.TranscribeError).ShouldBe((TranscribeState.Running, "new-owner", 0, null));
        (await QueryAsync(db => db.RecordingSegments.CountAsync(s => s.RecordingId == lost))).ShouldBe(0);
        (await QueryAsync(db => db.LlmCalls.CountAsync(c => c.RecordingId == lost))).ShouldBe(0);
        (await QueryAsync(db => db.TranscriptionRuns.CountAsync(r => r.RecordingId == lost && r.Source == TranscriptionRunSource.Server))).ShouldBe(0);
        Jobs.Events.ShouldNotContain(e => e.RecordingId == lost);
        Jobs.Summaries.ShouldNotContain(j => j.RecordingId == lost);
        (await ReadSpeakersAsync(lost)).State.ShouldBe(SpeakersState.None);
    }
}
