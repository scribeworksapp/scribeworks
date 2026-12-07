using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Cleanup.Pipeline;

// The queue: a job is the recording's CleanTranscript row in state Queued (reason, mode asked for, QueuedAt), plus an item sent
// through the channel to wake the worker. An upload is only queued when the owner has auto clean-up on and an endpoint is set;
// requested and vocabulary jobs need only an endpoint. A recording already queued or running ignores a second job, except that
// a request for another mode changes a queued job's mode, and a vocabulary change during a run asks for one more run.
[RegisterSingleton(For = typeof(ICleanupQueue))]
public sealed class CleanupQueue(IServiceScopeFactory scopes, CleanupWork work, TimeProvider clock, ILogger<CleanupQueue> logger) : ICleanupQueue
{
    public async Task EnqueueAsync(CleanupJob job)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var owner = await db.Recordings.AsNoTracking()
            .Where(r => r.Id == job.RecordingId && r.DeletedAt == null)
            .Join(db.Users, r => r.UserId, u => u.Id, (r, u) => new { u.Id, u.CleanupAuto, u.CleanupDefaultMode })
            .SingleOrDefaultAsync();
        if (owner == null)
        {
            return;
        }
        var route = await scope.ServiceProvider.GetRequiredService<ILlmRouter>().RouteAsync(LlmTask.Cleanup, null, CancellationToken.None);
        if (route == null || (job.Reason == CleanupJobReason.AfterUpload && !owner.CleanupAuto))
        {
            return;
        }

        var outcome = Outcome.Ignored;
        await work.RowsLock.WaitAsync();
        try
        {
            var transcript = await db.CleanTranscripts.SingleOrDefaultAsync(t => t.RecordingId == job.RecordingId);
            outcome = Apply(db, transcript, job, owner.CleanupDefaultMode);
            if (outcome != Outcome.Ignored)
            {
                await db.SaveChangesAsync();
                if (outcome == Outcome.Queued)
                {
                    work.Send(new CleanupWorkItem(job.RecordingId, job.PartIndex));
                }
            }
        }
        finally
        {
            work.RowsLock.Release();
        }
        if (outcome != Outcome.Ignored)
        {
            await CleanupLive.SendAsync(scope.ServiceProvider.GetRequiredService<ILiveEvents>(), owner.Id, job.RecordingId, logger, CancellationToken.None);
        }
    }

    private enum Outcome
    {
        Ignored,
        Changed,
        Queued,
    }

    // Changed is a queued job's new mode or a running job's rerun flag: the row changed but nothing goes to the channel.
    private Outcome Apply(AppDbContext db, CleanTranscript? transcript, CleanupJob job, Engine.CleanupMode defaultMode)
    {
        if (job.PartIndex is { } part && transcript?.FailedParts.Any(p => p.PartIndex == part) != true)
        {
            return Outcome.Ignored;
        }

        if (transcript?.State == CleanTranscriptState.Queued)
        {
            if (job.Reason == CleanupJobReason.Requested && job.Mode is { } mode && mode != transcript.RequestedMode)
            {
                transcript.RequestedMode = mode;
                return Outcome.Changed;
            }
            return Outcome.Ignored;
        }

        if (transcript?.State == CleanTranscriptState.Running)
        {
            if (job.Reason == CleanupJobReason.VocabularyChange && !transcript.RerunRequested)
            {
                transcript.RerunRequested = true;
                return Outcome.Changed;
            }
            return Outcome.Ignored;
        }

        if (transcript == null)
        {
            transcript = new CleanTranscript { RecordingId = job.RecordingId };
            db.CleanTranscripts.Add(transcript);
        }
        transcript.State = CleanTranscriptState.Queued;
        transcript.RequestedMode = job.Mode ?? transcript.Mode ?? defaultMode;
        transcript.Reason = job.Reason switch
        {
            CleanupJobReason.AfterUpload => CleanTranscriptReason.Upload,
            CleanupJobReason.VocabularyChange => CleanTranscriptReason.VocabularyChange,
            _ => CleanTranscriptReason.Requested,
        };
        transcript.RequestedByUserId = job.RequestedByUserId;
        transcript.TriggerTermId = job.TriggerTermId;
        transcript.QueuedAt = clock.GetUtcNow();
        transcript.StartedAt = null;
        transcript.FailureKind = null;
        transcript.WaitingForProviderId = null;
        transcript.RetryAt = null;
        transcript.RerunRequested = false;
        if (job.PartIndex == null)
        {
            transcript.PartsDone = 0;
            transcript.PartsTotal = 0;
            transcript.FailedParts = [];
        }
        return Outcome.Queued;
    }
}
