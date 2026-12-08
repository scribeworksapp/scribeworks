using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;

namespace ScribeWorks.WebApi.Tests.Ai.RecordingAi;

// The summary and clean-up rows a finished job leaves, with the run that made them, written through AppDbContext (one of the
// allowed database exceptions, like AiKit). Recordings are made through the API.
public sealed class RecordingAiSeed(IServiceProvider services, TimeProvider clock)
{
    // A summary with one version per run id, oldest first. State Ready unless a waiting provider is given.
    public async Task SummaryAsync(Guid recordingId, IReadOnlyList<Guid> runIds, int parts = 1, Guid? waitingFor = null)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var now = clock.GetUtcNow();
        // The upload hook has queued a row already; this makes it what a finished (or waiting) job leaves.
        var summary = await db.Summaries.SingleOrDefaultAsync(s => s.RecordingId == recordingId);
        if (summary == null)
        {
            summary = new Summary { RecordingId = recordingId, Reason = SummaryJobReason.Upload, QueuedAt = now };
            db.Summaries.Add(summary);
        }

        summary.State = waitingFor == null ? SummaryState.Ready : SummaryState.Waiting;
        summary.UpdatedAt = now;
        summary.CurrentVersionNumber = runIds.Count;
        summary.LatestVersionNumber = runIds.Count;
        summary.WaitingForProviderId = waitingFor;
        summary.RetryAt = waitingFor == null ? null : now.AddMinutes(5);
        db.SummaryVersions.AddRange(runIds.Select((run, i) => new SummaryVersion
        {
            RecordingId = recordingId,
            Number = i + 1,
            Markdown = "# Notes",
            Kind = SummaryVersionKind.Generated,
            Parts = parts,
            RunId = run,
            MadeAt = now.AddMinutes(i),
        }));
        await db.SaveChangesAsync();
    }

    public async Task CleanupAsync(Guid recordingId, Guid? runId, Guid? waitingFor = null)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var clean = await db.CleanTranscripts.SingleOrDefaultAsync(c => c.RecordingId == recordingId);
        if (clean == null)
        {
            clean = new CleanTranscript { RecordingId = recordingId, QueuedAt = clock.GetUtcNow() };
            db.CleanTranscripts.Add(clean);
        }

        clean.State = waitingFor == null ? CleanTranscriptState.Ready : CleanTranscriptState.Waiting;
        clean.RunId = runId;
        clean.WaitingForProviderId = waitingFor;
        clean.RetryAt = waitingFor == null ? null : clock.GetUtcNow().AddMinutes(5);
        await db.SaveChangesAsync();
    }
}
