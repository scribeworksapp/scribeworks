using System.Threading.Channels;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Corrections;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Vocabulary;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;

namespace ScribeWorks.WebApi.Features.Cleanup.Pipeline;

/// <summary>Runs the clean-up queued on one recording. PartIndex retries one failed part instead of the whole transcript.</summary>
public interface ICleanupJobRunner
{
    Task RunAsync(Guid recordingId, int? partIndex, CancellationToken cancellationToken);
}

// Runs the job queued on one recording: the vocabulary, the engine, and the writes. The CleanTranscript row is the job's
// progress, and every state change tells the owner's open screens to re-read. Mode on the row changes only on success, so it
// always describes the stored text. A failed run keeps the old clean segments and the old Mode (C-CL1 shows raw for failed).
// A part retry replaces only that part's segments; a part that fails again stays a failed part.
[RegisterPerRequest(For = typeof(ICleanupJobRunner))]
public sealed class CleanupJobRunner(
    AppDbContext db,
    IServiceScopeFactory scopes,
    ILlmRouter router,
    IVocabularyResolver vocabulary,
    ICleanupEngine engine,
    ILiveEvents live,
    IRecordingEvents events,
    CleanupWork work,
    ICorrectionsAfterCleanup corrections,
    TimeProvider clock,
    ILogger<CleanupJobRunner> logger) : ICleanupJobRunner
{
    // D16: how long a job waits for its provider before it is tried again.
    public static readonly TimeSpan WaitBetweenTries = TimeSpan.FromMinutes(5);

    public async Task RunAsync(Guid recordingId, int? partIndex, CancellationToken cancellationToken)
    {
        var transcript = await db.CleanTranscripts.SingleOrDefaultAsync(t => t.RecordingId == recordingId, cancellationToken);
        if (transcript == null || transcript.State != CleanTranscriptState.Queued)
        {
            return;
        }

        var recording = await db.Recordings.AsNoTracking()
            .Where(r => r.Id == recordingId)
            .Select(r => new { r.UserId, r.DeletedAt })
            .SingleOrDefaultAsync(cancellationToken);
        if (recording == null || recording.DeletedAt != null)
        {
            await DropAsync(transcript, cancellationToken);
            return;
        }

        FailedPart? part = null;
        if (partIndex is { } index && (part = transcript.FailedParts.FirstOrDefault(p => p.PartIndex == index)) == null)
        {
            await EndAsync(transcript, recording.UserId, t => t.State = t.FailedParts.Count > 0 ? CleanTranscriptState.Partial : CleanTranscriptState.Ready, cancellationToken);
            await RaiseReadyAsync(transcript, recording.UserId);
            return;
        }

        var route = await router.RouteAsync(LlmTask.Cleanup, null, cancellationToken);
        if (route == null)
        {
            await FailAsync(transcript, recording.UserId, part != null, LlmFailureKind.Unreachable, cancellationToken);
            return;
        }

        await EndAsync(transcript, recording.UserId, t =>
        {
            t.State = CleanTranscriptState.Running;
            t.StartedAt = clock.GetUtcNow();
            t.FailureKind = null;
            if (part == null)
            {
                t.PartsDone = 0;
                t.PartsTotal = 0;
            }
        }, cancellationToken);

        var raw = await db.RecordingSegments.AsNoTracking()
            .Where(s => s.RecordingId == recordingId && (part == null || (s.Index >= part.FromIndex && s.Index <= part.ToIndex)))
            .OrderBy(s => s.Index)
            .Select(s => new RawSegment(s.Index, s.StartMs, s.EndMs, s.Text))
            .ToListAsync(cancellationToken);
        var run = new LlmRun(Guid.NewGuid(), recordingId, LlmTask.Cleanup, LlmCallKind.Run, recording.UserId);
        var progress = new ProgressWriter(scopes, live, logger, recordingId, recording.UserId, part == null, cancellationToken);
        CleanupOutput output;
        try
        {
            output = raw.Count == 0
                ? new CleanupOutput([], [], 0, 0, 0, 0, route.Primary, false)
                : await engine.CleanAsync(new CleanupInput(raw, transcript.RequestedMode, await vocabulary.ForUserAsync(recording.UserId, cancellationToken), route, run), progress, cancellationToken);
        }
        catch (LlmFailureException failure)
        {
            await progress.FlushAsync();
            await StopAsync(transcript, recording.UserId, part != null, failure.Failure.Kind, failure.Failure.ProviderId, route, cancellationToken);
            return;
        }
        await progress.FlushAsync();

        bool InFailedPart(int i) => output.FailedParts.Any(f => i >= f.FromIndex && i <= f.ToIndex);
        if (raw.Count > 0 && raw.All(s => InFailedPart(s.Index)))
        {
            await StopAsync(transcript, recording.UserId, part != null, output.FailureKind ?? LlmFailureKind.BadResponse, output.FailedProviderId, route, cancellationToken);
            return;
        }

        await SaveResultAsync(transcript, recording.UserId, part, raw, output.Segments.Where(s => !InFailedPart(s.Index)).ToList(), output, progress.Last, run, cancellationToken);
    }

    private async Task SaveResultAsync(
        CleanTranscript transcript,
        Guid ownerId,
        FailedPart? part,
        IReadOnlyList<RawSegment> raw,
        IReadOnlyList<CleanSegmentResult> results,
        CleanupOutput output,
        CleanupProgress? last,
        LlmRun run,
        CancellationToken cancellationToken)
    {
        var recordingId = transcript.RecordingId;
        var wanted = new HashSet<int>(raw.Select(s => s.Index));
        var again = output.FailedParts.Count > 0;
        await work.RowsLock.WaitAsync(cancellationToken);
        var rerun = false;
        try
        {
            await using var tx = await db.Database.BeginTransactionAsync(cancellationToken);
            var segments = db.CleanSegments.Where(s => s.RecordingId == recordingId);
            if (part == null)
            {
                await segments.ExecuteDeleteAsync(cancellationToken);
            }
            else
            {
                await segments.Where(s => s.Index >= part.FromIndex && s.Index <= part.ToIndex).ExecuteDeleteAsync(cancellationToken);
            }
            db.CleanSegments.AddRange(results.Where(r => wanted.Contains(r.Index)).Select(r => new CleanSegment
            {
                RecordingId = recordingId,
                Index = r.Index,
                Text = r.Text,
                ParagraphStart = r.ParagraphStart,
                KeptRaw = r.KeptRaw,
                Fixes = r.Fixes,
            }));
            await db.SaveChangesAsync(cancellationToken);
            await corrections.ApplyAsync(recordingId, part?.FromIndex, part?.ToIndex);
            await ReplaceApplicationsAsync(recordingId, cancellationToken);

            var failed = part == null
                ? output.FailedParts.OrderBy(f => f.PartIndex).ToList()
                : transcript.FailedParts.Where(f => f.PartIndex != part.PartIndex || again).ToList();
            var now = clock.GetUtcNow();
            rerun = await db.CleanTranscripts.AsNoTracking().Where(t => t.RecordingId == recordingId).Select(t => t.RerunRequested).SingleAsync(cancellationToken);
            transcript.FailedParts = failed;
            transcript.FailureKind = failed.Count > 0 ? output.FailureKind ?? transcript.FailureKind : null;
            transcript.PartsTotal = part == null ? last?.PartsTotal ?? 1 : transcript.PartsTotal;
            transcript.PartsDone = Math.Max(0, transcript.PartsTotal - failed.Count);
            transcript.RemovedWords = (part == null ? 0 : transcript.RemovedWords) + output.RemovedWords;
            transcript.Rewrites = (part == null ? 0 : transcript.Rewrites) + output.Rewrites;
            transcript.VocabularyFixes = (part == null ? 0 : transcript.VocabularyFixes) + output.VocabularyFixes;
            transcript.KeptRawCount = (part == null ? 0 : transcript.KeptRawCount) + output.KeptRawCount;
            transcript.Mode = transcript.RequestedMode;
            transcript.ModelName = output.MadeBy.Ref.ModelId;
            transcript.RunId = run.RunId;
            transcript.CleanedAt = now;
            transcript.RerunRequested = false;
            db.Entry(transcript).Property(t => t.RerunRequested).IsModified = true;
            transcript.State = failed.Count > 0 ? CleanTranscriptState.Partial : CleanTranscriptState.Ready;
            if (rerun)
            {
                transcript.State = CleanTranscriptState.Queued;
                transcript.QueuedAt = now;
                transcript.StartedAt = null;
            }
            await db.SaveChangesAsync(cancellationToken);
            await tx.CommitAsync(cancellationToken);
            if (rerun)
            {
                work.Send(new CleanupWorkItem(recordingId, null));
            }
        }
        finally
        {
            work.RowsLock.Release();
        }
        await CleanupLive.SendAsync(live, ownerId, recordingId, logger, cancellationToken);
        if (!rerun)
        {
            await RaiseReadyAsync(transcript, ownerId);
        }
    }

    // cleanup.ready, once per finished run: Ready or Partial. A run that queued a re-run is not finished, so the re-run raises it.
    // Best effort: the result is already saved, so a failed raise is logged and must not turn a finished clean-up into a failed one.
    private async Task RaiseReadyAsync(CleanTranscript transcript, Guid ownerId)
    {
        try
        {
            await events.RaiseAsync(EventTypes.CLEANUP_READY, transcript.RecordingId, ownerId, data: new Dictionary<string, string>
            {
                [CleanupReadyBody.MODE] = (transcript.Mode ?? transcript.RequestedMode).ToString().ToLowerInvariant(),
                [CleanupReadyBody.STATE] = transcript.State.ToString().ToLowerInvariant(),
            });
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Could not raise cleanup.ready for recording {RecordingId}", transcript.RecordingId);
        }
    }

    // The recording's rows follow the stored clean text: one row per term, counting its fixes in every clean segment.
    private async Task ReplaceApplicationsAsync(Guid recordingId, CancellationToken cancellationToken)
    {
        await db.VocabularyApplications.Where(a => a.RecordingId == recordingId).ExecuteDeleteAsync(cancellationToken);
        var counts = (await db.CleanSegments.AsNoTracking().Where(s => s.RecordingId == recordingId).Select(s => s.Fixes).ToListAsync(cancellationToken))
            .SelectMany(f => f)
            .GroupBy(f => f.TermId)
            .ToDictionary(g => g.Key, g => g.Count());
        if (counts.Count == 0)
        {
            return;
        }
        var ids = counts.Keys.ToList();
        var existing = await db.VocabularyTerms.AsNoTracking().Where(t => ids.Contains(t.Id)).Select(t => t.Id).ToListAsync(cancellationToken);
        var now = clock.GetUtcNow();
        db.VocabularyApplications.AddRange(existing.Select(id => new VocabularyApplication { TermId = id, RecordingId = recordingId, Count = counts[id], LastAppliedAt = now }));
        await db.SaveChangesAsync(cancellationToken);
    }

    // A total failure. When every model the task may use failed at the provider (D16), a whole run waits and is queued again at
    // RetryAt; a retry of one part keeps today's outcome, so the clean text it has stays. Anything else fails.
    private Task StopAsync(CleanTranscript transcript, Guid ownerId, bool isPart, LlmFailureKind kind, Guid? providerId, TaskRoute route, CancellationToken cancellationToken)
    {
        var waits = !isPart && FallbackRule.IsProviderLevel(kind) && !(kind == LlmFailureKind.ModelNotFound && FallbackRule.AllowedFallback(route) == null);
        return waits ? WaitAsync(transcript, ownerId, providerId, cancellationToken) : FailAsync(transcript, ownerId, isPart, kind, cancellationToken);
    }

    private Task WaitAsync(CleanTranscript transcript, Guid ownerId, Guid? providerId, CancellationToken cancellationToken) =>
        EndAsync(transcript, ownerId, t =>
        {
            t.State = CleanTranscriptState.Waiting;
            t.WaitingForProviderId = providerId;
            t.RetryAt = clock.GetUtcNow() + WaitBetweenTries;
            t.FailureKind = null;
            t.RerunRequested = false;
            db.Entry(t).Property(x => x.RerunRequested).IsModified = true;
        }, cancellationToken);

    // A total failure. A failed retry of one part leaves a transcript that has clean text Partial, with the same failed parts; anything else is Failed.
    private Task FailAsync(CleanTranscript transcript, Guid ownerId, bool isPart, LlmFailureKind kind, CancellationToken cancellationToken) =>
        EndAsync(transcript, ownerId, t =>
        {
            t.State = isPart && t.CleanedAt != null ? CleanTranscriptState.Partial : CleanTranscriptState.Failed;
            t.FailureKind = kind;
            t.RerunRequested = false;
            db.Entry(t).Property(x => x.RerunRequested).IsModified = true;
        }, cancellationToken);

    private async Task EndAsync(CleanTranscript transcript, Guid ownerId, Action<CleanTranscript> change, CancellationToken cancellationToken)
    {
        await work.RowsLock.WaitAsync(cancellationToken);
        try
        {
            change(transcript);
            await db.SaveChangesAsync(cancellationToken);
        }
        finally
        {
            work.RowsLock.Release();
        }
        await CleanupLive.SendAsync(live, ownerId, transcript.RecordingId, logger, cancellationToken);
    }

    // The recording was deleted while the job waited: its clean-up row, text and counts go too.
    private async Task DropAsync(CleanTranscript transcript, CancellationToken cancellationToken)
    {
        await work.RowsLock.WaitAsync(cancellationToken);
        try
        {
            await db.VocabularyApplications.Where(a => a.RecordingId == transcript.RecordingId).ExecuteDeleteAsync(cancellationToken);
            db.CleanTranscripts.Remove(transcript);
            await db.SaveChangesAsync(cancellationToken);
        }
        finally
        {
            work.RowsLock.Release();
        }
    }

    // Saves each finished part from its own scope (the engine reports from its own flow) and tells the owner. Reports go through a
    // channel to one writer, so they land in order, and FlushAsync waits for the last. A part retry reports to the screens only.
    private sealed class ProgressWriter : IProgress<CleanupProgress>
    {
        private readonly Channel<CleanupProgress> _reports = Channel.CreateUnbounded<CleanupProgress>();
        private readonly Task _writer;
        private readonly IServiceScopeFactory _scopes;
        private readonly ILiveEvents _live;
        private readonly ILogger _logger;
        private readonly Guid _recordingId;
        private readonly Guid _ownerId;
        private readonly bool _writeCounts;
        private readonly CancellationToken _cancellationToken;

        public ProgressWriter(IServiceScopeFactory scopes, ILiveEvents live, ILogger logger, Guid recordingId, Guid ownerId, bool writeCounts, CancellationToken cancellationToken)
        {
            (_scopes, _live, _logger, _recordingId, _ownerId, _writeCounts, _cancellationToken) = (scopes, live, logger, recordingId, ownerId, writeCounts, cancellationToken);
            _writer = Task.Run(WriteAllAsync, CancellationToken.None);
        }

        public CleanupProgress? Last { get; private set; }

        public void Report(CleanupProgress value)
        {
            Last = value;
            _reports.Writer.TryWrite(value);
        }

        public Task FlushAsync()
        {
            _reports.Writer.TryComplete();
            return _writer;
        }

        private async Task WriteAllAsync()
        {
            await foreach (var value in _reports.Reader.ReadAllAsync(CancellationToken.None))
            {
                await WriteAsync(value);
            }
        }

        private async Task WriteAsync(CleanupProgress value)
        {
            try
            {
                if (_writeCounts)
                {
                    using var scope = _scopes.CreateScope();
                    await scope.ServiceProvider.GetRequiredService<AppDbContext>().CleanTranscripts
                        .Where(t => t.RecordingId == _recordingId && t.State == CleanTranscriptState.Running)
                        .ExecuteUpdateAsync(s => s.SetProperty(t => t.PartsDone, value.PartsDone).SetProperty(t => t.PartsTotal, value.PartsTotal), _cancellationToken);
                }
                await CleanupLive.SendAsync(_live, _ownerId, _recordingId, _logger, _cancellationToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogWarning(ex, "Could not save the clean-up progress of recording {RecordingId}", _recordingId);
            }
        }
    }
}
