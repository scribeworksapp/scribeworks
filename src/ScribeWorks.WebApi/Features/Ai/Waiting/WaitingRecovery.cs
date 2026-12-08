using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Cleanup;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Features.Summaries.Data;

namespace ScribeWorks.WebApi.Features.Ai.Waiting;

// Every minute, queues the summaries and clean-ups that are Waiting for a provider (D16) and whose RetryAt has passed. They go
// back through the normal queues, which clear the wait and send the job to the worker; if the provider is still down the runner
// puts the job back to Waiting for another 5 minutes. A job that waits keeps the template, mode and model it was asked with.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class WaitingRecovery(IServiceScopeFactory scopes, TimeProvider clock, ILogger<WaitingRecovery> logger) : BackgroundService
{
    public static readonly TimeSpan Every = TimeSpan.FromMinutes(1);

    // A one-shot wait per pass, not a PeriodicTimer: a FakeTimeProvider calls a periodic timer back once for every minute a test
    // skips, so a test that moves the clock 90 days would run 130,000 passes (and the whole suite ran out of memory).
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var next = Task.Delay(Every, clock, stoppingToken);
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await next;
                // The next wait starts before the pass, so a clock that moves while a pass runs is never missed.
                next = Task.Delay(Every, clock, stoppingToken);
                await RunOnceAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Could not queue the jobs that were waiting for an AI provider");
            }
        }
    }

    // One pass: queue every waiting job that is due. Public so a test can drive a pass without waiting for the timer.
    public async Task RunOnceAsync(CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var now = clock.GetUtcNow();
        var summaries = await db.Summaries.AsNoTracking()
            .Where(s => s.State == SummaryState.Waiting && s.RetryAt != null && s.RetryAt <= now)
            .OrderBy(s => s.QueuedAt)
            .ToListAsync(cancellationToken);
        var cleanups = await db.CleanTranscripts.AsNoTracking()
            .Where(t => t.State == CleanTranscriptState.Waiting && t.RetryAt != null && t.RetryAt <= now)
            .OrderBy(t => t.QueuedAt)
            .ToListAsync(cancellationToken);

        var summaryQueue = scope.ServiceProvider.GetRequiredService<ISummaryQueue>();
        foreach (var summary in summaries)
        {
            // The queue would check an upload's settings again; the job was queued once already, so it is asked for as a request.
            var reason = summary.Reason == Summaries.Data.SummaryJobReason.Backfill ? Summaries.SummaryJobReason.Backfill : Summaries.SummaryJobReason.Requested;
            ModelRef? picked = summary.OverrideProviderId is { } provider && summary.OverrideModelId is { } model ? new ModelRef(provider, model) : null;
            await summaryQueue.EnqueueAsync(new SummaryJob(summary.RecordingId, reason, summary.RequestedTemplateId, summary.RequestedByUserId, picked));
        }

        var cleanupQueue = scope.ServiceProvider.GetRequiredService<ICleanupQueue>();
        foreach (var transcript in cleanups)
        {
            var reason = transcript.Reason == CleanTranscriptReason.VocabularyChange ? CleanupJobReason.VocabularyChange : CleanupJobReason.Requested;
            await cleanupQueue.EnqueueAsync(new CleanupJob(transcript.RecordingId, reason, transcript.RequestedMode, null, transcript.RequestedByUserId, transcript.TriggerTermId));
        }

        if (summaries.Count + cleanups.Count > 0)
        {
            logger.LogInformation("Queued {Summaries} summaries and {Cleanups} clean-ups that were waiting for an AI provider", summaries.Count, cleanups.Count);
        }
    }
}
