using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Cleanup.Pipeline;

#pragma warning disable S1135 // The TODO marks temporary behaviour, as the brief asks.
// TODO: replaced by the real queue and worker. Until then it only writes the Queued row, and nothing runs it.
#pragma warning restore S1135
// An upload is only queued when the owner has auto clean-up on and an endpoint is set; otherwise it gets no row.
// A second job for a recording that is already queued or running is ignored.
[RegisterSingleton(For = typeof(ICleanupQueue))]
public sealed class StubCleanupQueue(IServiceScopeFactory scopes, TimeProvider clock) : ICleanupQueue
{
    public async Task EnqueueAsync(CleanupJob job)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var owner = await db.Recordings.AsNoTracking()
            .Where(r => r.Id == job.RecordingId && r.DeletedAt == null)
            .Join(db.Users, r => r.UserId, u => u.Id, (r, u) => new { u.CleanupAuto, u.CleanupDefaultMode })
            .SingleOrDefaultAsync();
        if (owner == null)
        {
            return;
        }
        if (job.Reason == CleanupJobReason.AfterUpload)
        {
            var setup = await scope.ServiceProvider.GetRequiredService<ILlmSettings>().GetAsync(CancellationToken.None);
            if (!owner.CleanupAuto || setup.Endpoint == null)
            {
                return;
            }
        }

        var now = clock.GetUtcNow();
        var transcript = await db.CleanTranscripts.SingleOrDefaultAsync(t => t.RecordingId == job.RecordingId);
        if (transcript == null)
        {
            transcript = new CleanTranscript { RecordingId = job.RecordingId };
            db.CleanTranscripts.Add(transcript);
        }
        else if (transcript.State is CleanTranscriptState.Queued or CleanTranscriptState.Running)
        {
            return;
        }
        transcript.State = CleanTranscriptState.Queued;
        transcript.RequestedMode = job.Mode ?? owner.CleanupDefaultMode;
        transcript.Reason = job.Reason switch
        {
            CleanupJobReason.AfterUpload => CleanTranscriptReason.Upload,
            CleanupJobReason.VocabularyChange => CleanTranscriptReason.VocabularyChange,
            _ => CleanTranscriptReason.Requested,
        };
        transcript.RequestedByUserId = job.RequestedByUserId;
        transcript.TriggerTermId = job.TriggerTermId;
        transcript.QueuedAt = now;
        transcript.StartedAt = null;
        transcript.PartsDone = 0;
        transcript.PartsTotal = 0;
        transcript.FailedParts = [];
        transcript.FailureKind = null;
        transcript.RerunRequested = false;
        await db.SaveChangesAsync();
    }
}
