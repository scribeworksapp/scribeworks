using System.Threading.Channels;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.Transcription;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Matching;

namespace ScribeWorks.WebApi.Features.Speakers;

// Takes queued recordings one at a time, newest first, and runs the diarizer on each one's audio. Each job gets its own scope
// and has no signed-in person: rows are read by recording id. On start-up a run left running goes back in the queue, and every
// recording that has audio but was never looked at is queued once. A job that fails is logged and marked failed, so the loop
// never stops. Each run holds HeavyJobGate. Progress is written at most once per percent, and the owner's screens are told on each state change and every
// ten percent.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed partial class SpeakerJobRunner(
    IServiceScopeFactory scopes,
    SpeakerJobSignal signal,
    HeavyJobGate heavyJobs,
    TimeProvider clock,
    ILogger<SpeakerJobRunner> logger) : BackgroundService
{
    public const string GENERIC_FAILURE = "Something went wrong while finding speakers. Try again.";

    private const int NOTIFY_EVERY_PCT = 10;

    private static readonly TimeSpan BACK_OFF = TimeSpan.FromSeconds(5);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await QueueLeftoversAsync(stoppingToken);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogStartupFailed(e);
        }

        try
        {
            while (true)
            {
                await RunQueueAsync(stoppingToken);
                await signal.WaitAsync(stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // The host is stopping. A run that was in flight stays running and is queued again at the next start.
        }
    }

    private async Task QueueLeftoversAsync(CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Recordings
            .Where(r => r.SpeakersState == SpeakersState.Running || (r.SpeakersState == SpeakersState.None && r.AudioBlobKey != null && r.DeletedAt == null && (r.TranscribeState == TranscribeState.None || r.TranscribeState == TranscribeState.Done)))
            .ExecuteUpdateAsync(set => set
                .SetProperty(r => r.SpeakersState, SpeakersState.Queued)
                .SetProperty(r => r.SpeakersProgress, 0), ct);
    }

    private async Task RunQueueAsync(CancellationToken ct)
    {
        while (true)
        {
            Guid id;
            try
            {
                if (await NextIdAsync(ct) is not { } next)
                {
                    return;
                }

                id = next;
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                // The database isn't answering: wait, then look again, instead of spinning or stopping the host.
                LogQueueReadFailed(e);
                await Task.Delay(BACK_OFF, clock, ct);
                continue;
            }

            try
            {
                // One heavy job at a time on an instance: a transcription run holds the same gate.
                using var turn = await heavyJobs.EnterAsync(ct);
                await RunAsync(id, ct);
            }
            catch (Exception e) when (e is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                // A failure before the run was marked running would pick the same row again for ever, so it ends here as failed.
                LogJobFailed(e, id);
                await GiveUpOnAsync(id, ct);
            }
        }
    }

    private async Task GiveUpOnAsync(Guid id, CancellationToken ct)
    {
        try
        {
            using var scope = scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Recordings
                .Where(r => r.Id == id && (r.SpeakersState == SpeakersState.Queued || r.SpeakersState == SpeakersState.Running))
                .ExecuteUpdateAsync(set => set
                    .SetProperty(r => r.SpeakersState, SpeakersState.Failed)
                    .SetProperty(r => r.SpeakersError, GENERIC_FAILURE), ct);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            // Not even that could be written: back off so the same row isn't retried in a hot loop.
            LogJobFailed(e, id);
            await Task.Delay(BACK_OFF, clock, ct);
        }
    }

    private async Task<Guid?> NextIdAsync(CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var recordings = await db.Recordings.AsNoTracking()
            .Where(r => r.SpeakersState == SpeakersState.Queued && r.DeletedAt == null && r.AudioBlobKey != null)
            .ToListAsync(ct);
        // Ordered in memory so the order never depends on how SQLite translates a DateTimeOffset sort.
        return recordings.OrderByDescending(r => r.UploadedAt).ThenBy(r => r.Id).Select(r => (Guid?)r.Id).FirstOrDefault();
    }

    private async Task RunAsync(Guid id, CancellationToken ct)
    {
        Recording recording;
        using (var scope = scopes.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var found = await db.Recordings.SingleOrDefaultAsync(r => r.Id == id, ct);
            if (found is not { DeletedAt: null, AudioBlobKey: not null, SpeakersState: SpeakersState.Queued })
            {
                return;
            }

            found.SpeakersState = SpeakersState.Running;
            found.SpeakersProgress = 0;
            found.SpeakersError = null;
            await db.SaveChangesAsync(ct);
            recording = found;
        }

        await NotifyAsync(recording, ct);
        try
        {
            await DiarizeAndApplyAsync(recording, ct);
            await FinishAsync(recording, SpeakersState.Done, null, ct);
        }
        catch (DiarizationException e)
        {
            await FinishAsync(recording, SpeakersState.Failed, e.UserMessage, ct);
        }
        catch (Exception e) when (e is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            LogJobFailed(e, id);
            await FinishAsync(recording, SpeakersState.Failed, GENERIC_FAILURE, ct);
        }
    }

    private async Task DiarizeAndApplyAsync(Recording recording, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var services = scope.ServiceProvider;
        var diarizer = services.GetRequiredService<ISpeakerDiarizer>();
        var blobs = services.GetRequiredService<IBlobStore>();
        var matching = services.GetRequiredService<IOwnerVoiceMatching>();
        var wantVoices = await matching.WantsVoicesAsync(recording.Id);

        var reports = Channel.CreateUnbounded<int>();
        var writer = WriteProgressAsync(recording, reports.Reader, ct);
        Diarization diarization;
        try
        {
            await using var local = await blobs.GetLocalFileAsync(recording.AudioBlobKey!, ct);
            diarization = await diarizer.DiarizeAsync(local.Path, recording.SpeakersExpected, wantVoices, new ChannelProgress(reports.Writer), ct);
        }
        finally
        {
            reports.Writer.TryComplete();
            await writer;
        }

        // One transaction: the speakers, the stored turns and the owner matching change together, all on this scope's context. If
        // matching throws, the run fails and the earlier speakers stay as they were.
        var turns = diarization.Turns;
        var db = services.GetRequiredService<AppDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var numbers = await services.GetRequiredService<ISpeakerResults>().ApplyAsync(recording.Id, turns, recording.SpeakersKeepFixes);
        await ReplaceStoredTurnsAsync(db, recording.Id, turns, numbers, ct);
        await matching.ApplyAsync(recording.Id, numbers, diarization.Voices);
        await transaction.CommitAsync(ct);
        recording.SpeakersEngine = diarizer.EngineLabel;
    }

    // The stored turns are the latest run's, whoever found them.
    private static async Task ReplaceStoredTurnsAsync(AppDbContext db, Guid recordingId, IReadOnlyList<SpeakerTurn> turns, IReadOnlyDictionary<int, int> numbers, CancellationToken ct)
    {
        await db.RecordingSpeakerTurns.Where(t => t.RecordingId == recordingId).ExecuteDeleteAsync(ct);
        // A turn whose cluster no line uses has no speaker, so it is not kept.
        db.RecordingSpeakerTurns.AddRange(turns.Where(t => numbers.ContainsKey(t.Cluster)).OrderBy(t => t.StartMs).Select((t, index) => new RecordingSpeakerTurn
        {
            RecordingId = recordingId,
            Index = index,
            StartMs = t.StartMs,
            EndMs = t.EndMs,
            Number = numbers[t.Cluster],
        }));
        await db.SaveChangesAsync(ct);
    }

    private async Task WriteProgressAsync(Recording recording, ChannelReader<int> reports, CancellationToken ct)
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
                using var scope = scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                await db.Recordings.Where(r => r.Id == recording.Id).ExecuteUpdateAsync(set => set.SetProperty(r => r.SpeakersProgress, value), ct);
                if (value / NOTIFY_EVERY_PCT > written / NOTIFY_EVERY_PCT)
                {
                    await NotifyAsync(recording, ct);
                }

                written = value;
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                LogJobFailed(e, recording.Id);
            }
        }
    }

    private async Task FinishAsync(Recording recording, SpeakersState state, string? error, CancellationToken ct)
    {
        var done = state == SpeakersState.Done;
        var engine = done ? recording.SpeakersEngine : null;
        var foundAt = done ? clock.GetUtcNow() : (DateTimeOffset?)null;
        using (var scope = scopes.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var update = db.Recordings.Where(r => r.Id == recording.Id);
            if (done)
            {
                await update.ExecuteUpdateAsync(set => set
                    .SetProperty(r => r.SpeakersState, state)
                    .SetProperty(r => r.SpeakersProgress, 100)
                    .SetProperty(r => r.SpeakersError, (string?)null)
                    .SetProperty(r => r.SpeakersFoundAt, foundAt)
                    .SetProperty(r => r.SpeakersSource, SpeakersSource.Server)
                    .SetProperty(r => r.SpeakersEngine, engine), ct);
            }
            else
            {
                await update.ExecuteUpdateAsync(set => set
                    .SetProperty(r => r.SpeakersState, state)
                    .SetProperty(r => r.SpeakersError, error), ct);
            }
        }

        await NotifyAsync(recording, ct);
    }

    private async Task NotifyAsync(Recording recording, CancellationToken ct)
    {
        try
        {
            using var scope = scopes.CreateScope();
            await scope.ServiceProvider.GetRequiredService<ILiveEvents>().ToPersonAsync(recording.UserId, new RecordingChanged(recording.Id), ct);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogNotifyFailed(e, recording.Id);
        }
    }

    // Reports arrive on the diarizer's thread; they are written to the database on the runner's own.
    private sealed class ChannelProgress(ChannelWriter<int> writer) : IProgress<int>
    {
        // The diarizer calls this on a native thread: it must never throw.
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

    [LoggerMessage(Level = LogLevel.Error, Message = "Finding speakers failed for recording {RecordingId}")]
    private partial void LogJobFailed(Exception exception, Guid recordingId);

    [LoggerMessage(Level = LogLevel.Error, Message = "Could not read the speakers queue; trying again shortly")]
    private partial void LogQueueReadFailed(Exception exception);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not tell the owner about a speakers change on recording {RecordingId}")]
    private partial void LogNotifyFailed(Exception exception, Guid recordingId);

    [LoggerMessage(Level = LogLevel.Error, Message = "Could not queue the recordings that were waiting for speakers at start-up")]
    private partial void LogStartupFailed(Exception exception);
}
