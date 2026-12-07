using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;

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
            await SendLiveAsync(recordingId, stoppingToken);
            return;
        }
        await RenumberAsync(stoppingToken);
        await SendLiveAsync(recordingId, stoppingToken);
    }

    // The one place that sees every end of a job: the runner finishing (Ready, or Failed by its own plain words) and the
    // worker's own failure path. Open screens re-read on it, so the list's Summary column and the card change without a poll.
    // A job that left the row Waiting tells the screens too. A job that left the row none of Ready, Failed or Waiting (the row is gone) sends nothing. Best effort, like every live send.
    private async Task SendLiveAsync(Guid recordingId, CancellationToken cancellationToken)
    {
        try
        {
            using var scope = scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var ended = await db.Summaries.AsNoTracking()
                .Where(s => s.RecordingId == recordingId && (s.State == SummaryState.Ready || s.State == SummaryState.Failed || s.State == SummaryState.Waiting))
                .Select(s => new { s.State, s.TemplateName })
                .SingleOrDefaultAsync(cancellationToken);
            var ownerId = await db.Recordings.AsNoTracking().Where(r => r.Id == recordingId).Select(r => (Guid?)r.UserId).SingleOrDefaultAsync(cancellationToken);
            if (ended != null && ownerId != null)
            {
                if (ended.State == SummaryState.Ready)
                {
                    await RaiseReadyAsync(scope.ServiceProvider, recordingId, ownerId.Value, ended.TemplateName);
                }
                await scope.ServiceProvider.GetRequiredService<ILiveEvents>().ToPersonAsync(ownerId.Value, new RecordingChanged(recordingId), cancellationToken);
            }
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Could not send the live event for the summary of recording {RecordingId}", recordingId);
        }
    }

    // summary.ready, best effort and before the live send, so neither failure drops the other. A missing template name is left out.
    private async Task RaiseReadyAsync(IServiceProvider services, Guid recordingId, Guid ownerId, string? templateName)
    {
        try
        {
            var data = new Dictionary<string, string>();
            if (templateName != null)
            {
                data[SummaryReadyBody.TEMPLATE] = templateName;
            }
            await services.GetRequiredService<IRecordingEvents>().RaiseAsync(EventTypes.SUMMARY_READY, recordingId, ownerId, data: data);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Could not raise summary.ready for recording {RecordingId}", recordingId);
        }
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
