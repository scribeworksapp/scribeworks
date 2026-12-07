using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Summaries.Pipeline;

// The queue: each job is a summary row in state Queued (reason, requested template, QueuedAt, Position), plus an id sent
// through the channel to wake the worker. A summary that is already queued or running ignores a second job.
// An upload is only queued when summaries are on, an endpoint is set and the transcript is long enough; otherwise it gets no
// row, and the card works out none / notSetUp / tooShort when it is built. Requested and Backfill jobs ignore those checks.
[RegisterSingleton(For = typeof(ISummaryQueue))]
public sealed class SummaryQueue(IServiceScopeFactory scopes, SummaryWork work, TimeProvider clock) : ISummaryQueue
{
    public async Task EnqueueAsync(SummaryJob job)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var recording = await db.Recordings.AsNoTracking()
            .Where(r => r.Id == job.RecordingId && r.DeletedAt == null)
            .Select(r => r.Id)
            .SingleOrDefaultAsync();
        if (recording == Guid.Empty)
        {
            return;
        }
        if (job.Reason == SummaryJobReason.AfterUpload)
        {
            var setup = await scope.ServiceProvider.GetRequiredService<ILlmSettings>().GetAsync(CancellationToken.None);
            if (!setup.AutoSummarise || await scope.ServiceProvider.GetRequiredService<ILlmRouter>().RouteAsync(LlmTask.Summary, null, CancellationToken.None) == null
                || (await SpeechLengths.ForAsync(db, [job.RecordingId])).GetValueOrDefault(job.RecordingId) < SpeechLength.MIN_WORDS)
            {
                return;
            }
        }

        await work.RowsLock.WaitAsync();
        try
        {
            var now = clock.GetUtcNow();
            var summary = await db.Summaries.SingleOrDefaultAsync(s => s.RecordingId == job.RecordingId);
            if (summary == null)
            {
                summary = new Summary { RecordingId = job.RecordingId };
                db.Summaries.Add(summary);
            }
            else if (summary.State is not (SummaryState.Ready or SummaryState.Failed or SummaryState.Waiting))
            {
                return;
            }
            summary.State = SummaryState.Queued;
            summary.Reason = job.Reason switch
            {
                SummaryJobReason.AfterUpload => Data.SummaryJobReason.Upload,
                SummaryJobReason.Backfill => Data.SummaryJobReason.Backfill,
                _ => Data.SummaryJobReason.Requested,
            };
            summary.RequestedTemplateId = job.TemplateId;
            summary.RequestedByUserId = job.RequestedByUserId;
            summary.OverrideProviderId = job.OverrideModel?.ProviderId;
            summary.OverrideModelId = job.OverrideModel?.ModelId;
            summary.WaitingForProviderId = null;
            summary.RetryAt = null;
            summary.QueuedAt = now;
            summary.StartedAt = null;
            summary.UpdatedAt = now;
            summary.PartsDone = 0;
            summary.PartsTotal = 0;
            summary.Error = null;
            await db.SaveChangesAsync();
            await SummaryPositions.RenumberAsync(db, CancellationToken.None);
            work.Send(job.RecordingId);
        }
        finally
        {
            work.RowsLock.Release();
        }
    }

    // Backfill jobs that have not been picked yet go away. Their rows are dropped (a backfill only ever queues recordings with no
    // summary); a row that somehow has versions goes back to Ready. The ids already in the channel are skipped by the worker.
    public async Task CancelBackfillAsync()
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await work.RowsLock.WaitAsync();
        try
        {
            var queued = await db.Summaries
                .Where(s => s.Reason == Data.SummaryJobReason.Backfill && s.State == SummaryState.Queued && s.StartedAt == null)
                .ToListAsync();
            foreach (var summary in queued)
            {
                if (summary.CurrentVersionNumber == null)
                {
                    db.Summaries.Remove(summary);
                }
                else
                {
                    summary.State = SummaryState.Ready;
                    summary.Position = null;
                    summary.UpdatedAt = clock.GetUtcNow();
                }
            }
            await db.SaveChangesAsync();
            await SummaryPositions.RenumberAsync(db, CancellationToken.None);
        }
        finally
        {
            work.RowsLock.Release();
        }
    }
}
