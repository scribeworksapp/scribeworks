using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;

namespace ScribeWorks.WebApi.Features.Summaries.Pipeline;

// Runs queued summaries one at a time, in the order the queue sent them, so a small local model is never swamped. It only
// acts on ids that arrive through the channel (the queue and SummaryRecovery send them); with nothing queued it does nothing.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class SummaryWorker(IServiceScopeFactory scopes, SummaryWork work, TimeProvider clock, ILogger<SummaryWorker> logger) : BackgroundService
{
    public const string FAILURE_TEXT = "The summary could not be made. Try again, and check Settings if it keeps failing.";

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var recordingId in work.Reader.ReadAllAsync(stoppingToken))
        {
            try
            {
                await ProcessAsync(recordingId, stoppingToken);
            }
            finally
            {
                work.Done();
            }
        }
    }

    private async Task ProcessAsync(Guid recordingId, CancellationToken stoppingToken)
    {
        if (!await TakeAsync(recordingId, stoppingToken))
        {
            return;
        }
        try
        {
            using var scope = scopes.CreateScope();
            await scope.ServiceProvider.GetRequiredService<ISummaryJobRunner>().RunAsync(recordingId, stoppingToken);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Shutting down: the row stays as it is, and SummaryRecovery puts it back in line on the next start.
            throw;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Summary job for recording {RecordingId} failed", recordingId);
            await FailAsync(recordingId, stoppingToken);
            return;
        }
        await RenumberAsync(stoppingToken);
    }

    // Marks the job as picked, so it counts as running for the positions behind it. False when the row is gone or no longer queued.
    private async Task<bool> TakeAsync(Guid recordingId, CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await work.RowsLock.WaitAsync(cancellationToken);
        try
        {
            var summary = await db.Summaries.SingleOrDefaultAsync(s => s.RecordingId == recordingId, cancellationToken);
            if (summary == null || summary.State != SummaryState.Queued || summary.StartedAt != null)
            {
                return false;
            }
            var now = clock.GetUtcNow();
            summary.StartedAt = now;
            summary.UpdatedAt = now;
            await db.SaveChangesAsync(cancellationToken);
            await SummaryPositions.RenumberAsync(db, cancellationToken);
            return true;
        }
        finally
        {
            work.RowsLock.Release();
        }
    }

    private async Task FailAsync(Guid recordingId, CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await work.RowsLock.WaitAsync(cancellationToken);
        try
        {
            var summary = await db.Summaries.SingleOrDefaultAsync(s => s.RecordingId == recordingId, cancellationToken);
            if (summary != null)
            {
                summary.State = SummaryState.Failed;
                summary.Error = FAILURE_TEXT;
                summary.Position = null;
                summary.UpdatedAt = clock.GetUtcNow();
                await db.SaveChangesAsync(cancellationToken);
            }
            await SummaryPositions.RenumberAsync(db, cancellationToken);
        }
        finally
        {
            work.RowsLock.Release();
        }
    }

    private async Task RenumberAsync(CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        await work.RowsLock.WaitAsync(cancellationToken);
        try
        {
            await SummaryPositions.RenumberAsync(scope.ServiceProvider.GetRequiredService<AppDbContext>(), cancellationToken);
        }
        finally
        {
            work.RowsLock.Release();
        }
    }
}
