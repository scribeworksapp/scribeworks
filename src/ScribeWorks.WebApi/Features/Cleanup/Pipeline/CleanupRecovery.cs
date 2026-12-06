using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;

namespace ScribeWorks.WebApi.Features.Cleanup.Pipeline;

// On start: a clean-up left Running when the server stopped goes back to Queued, and every queued row is sent through the
// channel again in its old order (QueuedAt). A part retry cut off by the restart runs again as a full clean-up.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class CleanupRecovery(IServiceScopeFactory scopes, CleanupWork work, ILogger<CleanupRecovery> logger) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await work.RowsLock.WaitAsync(cancellationToken);
        try
        {
            var open = await db.CleanTranscripts
                .Where(t => t.State == CleanTranscriptState.Queued || t.State == CleanTranscriptState.Running)
                .ToListAsync(cancellationToken);
            foreach (var transcript in open)
            {
                transcript.State = CleanTranscriptState.Queued;
                transcript.StartedAt = null;
            }
            await db.SaveChangesAsync(cancellationToken);
            foreach (var transcript in open.OrderBy(t => t.QueuedAt).ThenBy(t => t.RecordingId))
            {
                work.Send(new CleanupWorkItem(transcript.RecordingId, null));
            }
            if (open.Count > 0)
            {
                logger.LogInformation("Re-queued {Count} clean-ups after a restart", open.Count);
            }
        }
        finally
        {
            work.RowsLock.Release();
        }
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
