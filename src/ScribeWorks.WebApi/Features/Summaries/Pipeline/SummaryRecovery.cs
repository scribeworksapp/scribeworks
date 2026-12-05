using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;

namespace ScribeWorks.WebApi.Features.Summaries.Pipeline;

// On start: a summary left running when the server stopped goes back to Queued, and every queued row is sent through the
// channel again in its old order (QueuedAt). Saved part notes are kept, so the runner can carry on from the next part.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class SummaryRecovery(IServiceScopeFactory scopes, SummaryWork work, TimeProvider clock, ILogger<SummaryRecovery> logger) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await work.RowsLock.WaitAsync(cancellationToken);
        try
        {
            var open = await db.Summaries
                .Where(s => s.State == SummaryState.Queued || s.State == SummaryState.Detecting || s.State == SummaryState.Summarising || s.State == SummaryState.Combining)
                .ToListAsync(cancellationToken);
            var now = clock.GetUtcNow();
            foreach (var summary in open)
            {
                summary.State = SummaryState.Queued;
                summary.StartedAt = null;
                summary.UpdatedAt = now;
            }
            await db.SaveChangesAsync(cancellationToken);
            await SummaryPositions.RenumberAsync(db, cancellationToken);
            foreach (var summary in open.OrderBy(s => s.QueuedAt).ThenBy(s => s.RecordingId))
            {
                work.Send(summary.RecordingId);
            }
            if (open.Count > 0)
            {
                logger.LogInformation("Re-queued {Count} summaries after a restart", open.Count);
            }
        }
        finally
        {
            work.RowsLock.Release();
        }
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
