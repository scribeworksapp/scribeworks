using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Cleanup.Pipeline;

// Runs queued clean-ups one at a time, in the order the queue sent them. It is independent of the summary worker: both may be
// calling the model at once. It only acts on items that arrive through the channel (the queue and CleanupRecovery send them).
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class CleanupWorker(IServiceScopeFactory scopes, CleanupWork work, ILogger<CleanupWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var item in work.Reader.ReadAllAsync(stoppingToken))
        {
            try
            {
                await ProcessAsync(item, stoppingToken);
            }
            finally
            {
                work.Done();
            }
        }
    }

    private async Task ProcessAsync(CleanupWorkItem item, CancellationToken stoppingToken)
    {
        try
        {
            using var scope = scopes.CreateScope();
            await scope.ServiceProvider.GetRequiredService<ICleanupJobRunner>().RunAsync(item.RecordingId, item.PartIndex, stoppingToken);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Shutting down: the row stays Running, and CleanupRecovery puts it back in line on the next start.
            throw;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Clean-up job for recording {RecordingId} failed", item.RecordingId);
            await FailAsync(item.RecordingId, stoppingToken);
        }
    }

    // The runner fails jobs it understands by itself; this is for anything it did not expect. The old clean text and Mode stay.
    private async Task FailAsync(Guid recordingId, CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await work.RowsLock.WaitAsync(cancellationToken);
        try
        {
            var transcript = await db.CleanTranscripts.SingleOrDefaultAsync(t => t.RecordingId == recordingId, cancellationToken);
            if (transcript == null)
            {
                return;
            }
            transcript.State = CleanTranscriptState.Failed;
            transcript.FailureKind = LlmFailureKind.BadResponse;
            transcript.RerunRequested = false;
            await db.SaveChangesAsync(cancellationToken);
            var ownerId = await db.Recordings.AsNoTracking().Where(r => r.Id == recordingId).Select(r => (Guid?)r.UserId).SingleOrDefaultAsync(cancellationToken);
            if (ownerId != null)
            {
                await CleanupLive.SendAsync(scope.ServiceProvider.GetRequiredService<ILiveEvents>(), ownerId.Value, recordingId, logger, cancellationToken);
            }
        }
        finally
        {
            work.RowsLock.Release();
        }
    }
}
