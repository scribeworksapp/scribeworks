using System.Threading.Channels;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Features.Transcription.Run;
using ScribeWorks.WebApi.Features.Transcription.Usage;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Transcription.Jobs;

// Takes queued server transcriptions, oldest first, and runs IFileTranscription on each one's audio under HeavyJobGate. Safe on a
// cluster (D26): a job is claimed by one atomic statement (K10) and kept by a lease that is renewed every 30 seconds while it runs.
// A lease that ran out, on any instance, makes the job claimable again, and the sweep every minute finds those. A runner that has
// lost its lease writes no state, lines, usage or events: the lease is checked in the same statement as every write, and just
// before the lines are applied. The one window left is a takeover during the apply itself, which replaces the lines with the same
// result; the later run's apply wins and the earlier one's state write is refused.
// Failure (D15): the first one puts the job back in the queue for 30 seconds later; the second ends it as Failed.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed partial class TranscriptionJobRunner(
    IServiceScopeFactory scopes,
    TranscriptionSignal signal,
    TranscriptionJobStore store,
    HeavyJobGate heavyJobs,
    ITranscriptionUsageLog usageLog,
    IRecordingEvents events,
    ILiveEvents live,
    TimeProvider clock,
    ILogger<TranscriptionJobRunner> logger) : BackgroundService
{
    public const string FAILURE_PREFIX = "The server couldn't transcribe this: ";

    public const string GENERIC_REASON = "something went wrong. Try again.";

    public const string UNAVAILABLE_REASON = "its speech model isn't available right now. Try again later, or ask your admin.";

    private const int NOTIFY_EVERY_PCT = 10;

    private static readonly TimeSpan SWEEP = TimeSpan.FromSeconds(60);

    private static readonly TimeSpan RENEW = TimeSpan.FromSeconds(30);

    private static readonly TimeSpan RETRY_AFTER = TimeSpan.FromSeconds(30);

    private static readonly TimeSpan BUSY_RETRY = TimeSpan.FromSeconds(10);

    private static readonly TimeSpan BUSY_LIMIT = TimeSpan.FromMinutes(10);

    private static readonly TimeSpan BACK_OFF = TimeSpan.FromSeconds(5);

    // One per process (K10's TranscribeClaimedBy).
    private readonly string _instance = Guid.NewGuid().ToString("N");

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        Task<bool>? wake = null;
        try
        {
            while (true)
            {
                using var round = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
                // Started before the round, so a long round doesn't push the next sweep back.
                var sweep = Task.Delay(SWEEP, clock, round.Token);
                var nextDueAt = await RunQueueAsync(stoppingToken);
                wake ??= signal.WaitAsync(stoppingToken).AsTask();
                var waiting = new List<Task> { wake, sweep };
                if (nextDueAt is { } due)
                {
                    waiting.Add(Task.Delay(due > clock.GetUtcNow() ? due - clock.GetUtcNow() : TimeSpan.Zero, clock, round.Token));
                }

                await Task.WhenAny(waiting);
                if (wake.IsCompleted)
                {
                    await wake;
                    wake = null;
                }

                await round.CancelAsync();
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // The host is stopping. A run in flight stays Running; its lease runs out and any instance takes it over.
        }
    }

    // Returns when a re-queued job becomes due, so the loop looks again then.
    private async Task<DateTimeOffset?> RunQueueAsync(CancellationToken ct)
    {
        while (true)
        {
            NextJob next;
            try
            {
                next = await store.NextAsync(ct);
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                // The database isn't answering: wait, then look again, instead of spinning or stopping the host.
                LogQueueReadFailed(e);
                await Task.Delay(BACK_OFF, clock, ct);
                return null;
            }

            if (next.Due is not { } id)
            {
                return next.NextDueAt;
            }

            try
            {
                // The gate comes before the claim: a job that waits behind a long speakers run must not hold a lease while it waits.
                // RunAsync lets the gate go as soon as the engine is done: waiting to apply the lines is not heavy work.
                using var turn = await heavyJobs.EnterAsync(ct);
                if (await store.ClaimAsync(id, _instance, ct))
                {
                    await RunAsync(id, turn, ct);
                }
            }
            catch (Exception e) when (e is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                // Nothing in a run's own handling should get here; if it does, don't pick the same row again in a hot loop.
                LogJobFailed(e, id);
                await Task.Delay(BACK_OFF, clock, ct);
            }
        }
    }

    private async Task RunAsync(Guid id, IDisposable turn, CancellationToken ct)
    {
        var claimed = await ReadClaimedAsync(id, ct);
        await NotifyAsync(claimed.OwnerId, id, ct);
        using var run = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var lost = false;
        void OnLost()
        {
            lost = true;
            run.Cancel();
        }

        var renewing = KeepLeaseAsync(id, OnLost, run.Token);
        try
        {
            // Read in here, so a row whose content can't be read ends as Failed instead of being claimed again for ever.
            var job = await ReadJobAsync(id, ct);
            if (!SpeechModelRef.TryParse(job.Model, out var model))
            {
                throw new TranscriptionFailedException("the speech model isn't valid.", retryable: false);
            }

            var transcript = await TranscribeAsync(job, model, run, OnLost);
            turn.Dispose();
            var first = await ApplyWhenFreeAsync(job, transcript, OnLost, run.Token);
            // The lines are readable now, so the first transcript is announced now: a run that is taken over before it completes
            // finds lines and doesn't announce it again, and one that dies after this point has already told people.
            if (first)
            {
                await Independently(job.Id, () => events.RaiseAsync(EventTypes.TRANSCRIPT_READY, job.Id, job.OwnerId));
            }

            if (!await store.CompleteAsync(id, _instance, ct))
            {
                return;
            }

            // Each follow-up logs its own failure; the job is Done already, so a failure can't undo it and must not stop the others.
            await Independently(id, () => usageLog.RecordAsync(id, job.OwnerId, model, transcript.Usage, ct));
            await Independently(id, () => QueueSpeakersAsync(id, ct));
            await FinishNotifyAsync(job.OwnerId, id, ct);
        }
        catch (OperationCanceledException) when (lost && !ct.IsCancellationRequested)
        {
            // Another instance took the job over: this one writes nothing more.
        }
        catch (Exception e) when (e is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            if (!lost)
            {
                await HandleFailureAsync(claimed, e, ct);
            }
        }
        finally
        {
            await run.CancelAsync();
            await renewing;
        }
    }

    private async Task<FileTranscript> TranscribeAsync(Job job, SpeechModelRef model, CancellationTokenSource run, Action onLost)
    {
        using var scope = scopes.CreateScope();
        var services = scope.ServiceProvider;
        var blobs = services.GetRequiredService<IBlobStore>();
        var file = services.GetRequiredService<IFileTranscription>();
        var reports = Channel.CreateUnbounded<int>();
        var writer = WriteProgressAsync(job, reports.Reader, run, onLost);
        try
        {
            await using var local = await blobs.GetLocalFileAsync(job.AudioKey, run.Token);
            return await file.RunAsync(local.Path, model, job.LanguagesAsInput(), new ChannelProgress(reports.Writer), run.Token);
        }
        finally
        {
            reports.Writer.TryComplete();
            await writer;
        }
    }

    // Renews the lease until the run ends. A renewal that finds the job is no longer ours stops the run.
    private async Task KeepLeaseAsync(Guid id, Action onLost, CancellationToken ct)
    {
        try
        {
            var next = Task.Delay(RENEW, clock, ct);
            while (true)
            {
                await next;
                next = Task.Delay(RENEW, clock, ct);
                try
                {
                    if (!await store.RenewAsync(id, _instance, ct))
                    {
                        onLost();
                        return;
                    }
                }
                catch (Exception e) when (e is not OperationCanceledException)
                {
                    // A missed renewal is retried on the next beat; the lease has two minutes in it.
                    LogJobFailed(e, id);
                }
            }
        }
        catch (OperationCanceledException)
        {
            // The run ended.
        }
    }

    // The apply is refused while a summary, clean-up or speakers job of the recording is queued or running. The finished transcript is
    // kept and only the apply is tried again, on the clock, with the lease renewed and no attempt counted. The heavy gate is not held
    // here: a queued speakers job needs it to finish.
    private async Task<bool> ApplyWhenFreeAsync(Job job, FileTranscript transcript, Action onLost, CancellationToken ct)
    {
        DateTimeOffset? giveUpAt = null;
        while (true)
        {
            // The lease is extended in the same statement that proves it is still ours. Past this point the lines are applied.
            if (!await store.RenewAsync(job.Id, _instance, ct))
            {
                onLost();
                throw new OperationCanceledException(ct);
            }

            try
            {
                return await ApplyAsync(job, transcript, ct);
            }
            catch (ConflictException e) when (e.Message == TranscriptApply.BUSY)
            {
                giveUpAt ??= clock.GetUtcNow() + BUSY_LIMIT;
                if (clock.GetUtcNow() >= giveUpAt)
                {
                    throw new TranscriptionFailedException("another job on this recording didn't finish in time.", retryable: true);
                }

                await Task.Delay(BUSY_RETRY, clock, ct);
            }
        }
    }

    private async Task Independently(Guid id, Func<Task> followUp)
    {
        try
        {
            await followUp();
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogJobFailed(e, id);
        }
    }

    // Applies the lines as a Server run. True when this is the recording's first transcript, which is when transcript.ready is raised.
    private async Task<bool> ApplyAsync(Job job, FileTranscript transcript, CancellationToken ct)
    {
        var id = job.Id;
        using var scope = scopes.CreateScope();
        var services = scope.ServiceProvider;
        var db = services.GetRequiredService<AppDbContext>();
        var recording = await db.Recordings.SingleAsync(r => r.Id == id, ct);
        var first = !await db.RecordingSegments.AnyAsync(s => s.RecordingId == id, ct);
        var now = clock.GetUtcNow();
        var request = new ReplaceTranscriptRequest(
            // Nothing the phone sent is lost: the replace writes these two onto the recording as given.
            PhoneName: job.PhoneName,
            Language: transcript.Language,
            Engine: transcript.EngineLabel,
            TranscribedAt: now,
            Languages: job.LanguagesAsInput(),
            Segments: transcript.Lines.Select(l => new SegmentInput(l.StartMs, l.EndMs, l.Text, Language: l.Language)).ToList(),
            Transcription: new TranscriptionDetailsInput(FinishedAt: now, TranscribingMs: transcript.TranscribingMs));
        await services.GetRequiredService<ITranscriptApply>().ApplyAsync(recording, request, TranscriptionRunSource.Server, recording.TranscribeRequestedBy);
        return first;
    }

    private async Task QueueSpeakersAsync(Guid id, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        await scope.ServiceProvider.GetRequiredService<ISpeakerJobs>().EnqueueAsync(id);
        ct.ThrowIfCancellationRequested();
    }

    private async Task HandleFailureAsync(Claimed job, Exception e, CancellationToken ct)
    {
        LogJobFailed(e, job.Id);
        var failed = e as TranscriptionFailedException;
        var retryable = failed?.Retryable ?? true;
        // An unavailable model's own message can name folders and settings, so it goes to the log only.
        var reason = FAILURE_PREFIX + (failed?.Reason ?? (e is SpeechModelUnavailableException ? UNAVAILABLE_REASON : GENERIC_REASON));
        var applied = retryable && job.Attempts == 0
            ? await store.RequeueAsync(job.Id, _instance, clock.GetUtcNow() + RETRY_AFTER, ct)
            : await store.FailAsync(job.Id, _instance, job.Attempts + 1, reason, ct);
        if (applied)
        {
            await FinishNotifyAsync(job.OwnerId, job.Id, ct);
        }
    }

    private async Task<Claimed> ReadClaimedAsync(Guid id, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Recordings.AsNoTracking().Where(x => x.Id == id).Select(x => new Claimed(x.Id, x.UserId, x.TranscribeAttempts)).SingleAsync(ct);
    }

    private async Task<Job> ReadJobAsync(Guid id, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var r = await db.Recordings.AsNoTracking().Where(x => x.Id == id)
            .Select(x => new Job(x.Id, x.UserId, x.AudioBlobKey!, x.TranscribeModel, x.PhoneName, x.Languages))
            .SingleAsync(ct);
        return r;
    }

    private async Task WriteProgressAsync(Job job, ChannelReader<int> reports, CancellationTokenSource run, Action onLost)
    {
        var written = 0;
        await foreach (var pct in reports.ReadAllAsync(CancellationToken.None))
        {
            var value = Math.Clamp(pct, 0, 99);
            if (value <= written)
            {
                continue;
            }

            try
            {
                if (!await store.ProgressAsync(job.Id, _instance, value, CancellationToken.None))
                {
                    // Not ours any more: nothing is written for it, and the run stops.
                    onLost();
                    return;
                }

                if (value / NOTIFY_EVERY_PCT > written / NOTIFY_EVERY_PCT)
                {
                    await NotifyOwnerAsync(job.OwnerId, job.Id, run.Token);
                }

                written = value;
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                LogJobFailed(e, job.Id);
            }
        }
    }

    // The owner's screens and the admins' page, after a state change.
    private async Task NotifyAsync(Guid ownerId, Guid id, CancellationToken ct)
    {
        await NotifyOwnerAsync(ownerId, id, ct);
        await NotifyAdminsAsync(ct);
    }

    private Task FinishNotifyAsync(Guid ownerId, Guid id, CancellationToken ct) => NotifyAsync(ownerId, id, ct);

    private async Task NotifyOwnerAsync(Guid ownerId, Guid id, CancellationToken ct)
    {
        try
        {
            await live.ToPersonAsync(ownerId, new RecordingChanged(id), ct);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogNotifyFailed(e, id);
        }
    }

    private async Task NotifyAdminsAsync(CancellationToken ct)
    {
        try
        {
            await live.ToAdminsAsync(new TranscriptionChanged(), ct);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogNotifyFailed(e, Guid.Empty);
        }
    }

    // What a failure needs, from plain columns only.
    private sealed record Claimed(Guid Id, Guid OwnerId, int Attempts);

    private sealed record Job(Guid Id, Guid OwnerId, string AudioKey, string? Model, string? PhoneName, IReadOnlyList<RecordingLanguageSpan>? Spans)
    {
        // What the person chose while recording, as the engine is told it.
        public IReadOnlyList<LanguageSpanInput>? LanguagesAsInput()
        {
            IReadOnlyList<LanguageSpanInput>? none = null;
            return Spans is { Count: > 0 } ? Spans.Select(l => new LanguageSpanInput(l.FromMs, l.Codes)).ToList() : none;
        }
    }

    // Reports arrive on the engine's thread; they are written to the database on the runner's own.
    private sealed class ChannelProgress(ChannelWriter<int> writer) : IProgress<int>
    {
        public void Report(int value)
        {
            try
            {
                writer.TryWrite(value);
            }
            catch (Exception)
            {
                // A lost progress step is harmless; the next one or the final state corrects it.
            }
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Server transcription failed for recording {RecordingId}")]
    private partial void LogJobFailed(Exception exception, Guid recordingId);

    [LoggerMessage(Level = LogLevel.Error, Message = "Could not read the transcription queue; trying again shortly")]
    private partial void LogQueueReadFailed(Exception exception);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not tell people about a transcription change on recording {RecordingId}")]
    private partial void LogNotifyFailed(Exception exception, Guid recordingId);
}
