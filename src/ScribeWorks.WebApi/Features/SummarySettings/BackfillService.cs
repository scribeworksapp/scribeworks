using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Pipeline;
using ScribeWorks.WebApi.Features.SummarySettings.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using QueueReason = ScribeWorks.WebApi.Features.Summaries.SummaryJobReason;
using StoredReason = ScribeWorks.WebApi.Features.Summaries.Data.SummaryJobReason;

namespace ScribeWorks.WebApi.Features.SummarySettings;

// Summarise all: queues a Backfill job for every recording with no summary, newest first so the oldest run last. The queue
// runs them one at a time. Whether it is running is read from the queue's own rows (a Backfill job not yet finished), so it
// is never out of step with the worker. A recording shorter than the minimum is left out, as an upload of it would be.
[RegisterPerRequest(For = typeof(IBackfillService))]
public sealed class BackfillService(AppDbContext db, ISummaryQueue queue, ILlmRouter router) : IBackfillService
{
    public async Task<BackfillStatusView> StatusAsync()
    {
        var without = (await WithoutSummaryAsync()).Count;
        var active = db.Summaries.AsNoTracking()
            .Where(s => s.Reason == StoredReason.Backfill && (s.State == SummaryState.Queued || s.State == SummaryState.Detecting || s.State == SummaryState.Summarising || s.State == SummaryState.Combining));
        var runStart = await active.OrderBy(s => s.QueuedAt).Select(s => (DateTimeOffset?)s.QueuedAt).FirstOrDefaultAsync();
        if (runStart == null)
        {
            return new BackfillStatusView(false, without, 0, Resting(without));
        }
        var done = await db.Summaries.AsNoTracking()
            .CountAsync(s => s.Reason == StoredReason.Backfill && s.State == SummaryState.Ready
                && s.CurrentVersionNumber != null && s.QueuedAt >= runStart);
        return new BackfillStatusView(true, without, done, $"Summarising {without} {Plural(without)}, oldest last.");
    }

    public async Task<BackfillStatusView> ApplyAsync(string action)
    {
        switch (action)
        {
            case "start":
                await StartAsync();
                break;
            case "stop":
                await queue.CancelBackfillAsync();
                break;
            default:
                throw new BadRequestException("The action must be start or stop.", "action");
        }
        return await StatusAsync();
    }

    private async Task StartAsync()
    {
        if (await router.RouteAsync(LlmTask.Summary, null, CancellationToken.None) == null)
        {
            throw new ConflictException("Set up the model endpoint before summarising existing recordings.");
        }
        var ids = await WithoutSummaryAsync();
        foreach (var id in ids)
        {
            await queue.EnqueueAsync(new SummaryJob(id, QueueReason.Backfill));
        }
    }

    // Ids of recordings (not deleted, long enough by SpeechLength) with no current summary version: no row, a failed row, or a row
    // with no text yet. Newest first.
    private async Task<List<Guid>> WithoutSummaryAsync()
    {
        var candidates = await db.Recordings.AsNoTracking()
            .Where(r => r.DeletedAt == null && !db.Summaries.Any(s => s.RecordingId == r.Id && s.CurrentVersionNumber != null))
            .OrderByDescending(r => r.RecordedAt).ThenByDescending(r => r.Id)
            .Select(r => r.Id)
            .ToListAsync();
        var lengths = await SpeechLengths.ForAsync(db, candidates);
        return candidates.Where(id => lengths.GetValueOrDefault(id) >= SpeechLength.MIN_WORDS).ToList();
    }

    private static string Resting(int without) => without switch
    {
        0 => "Every recording has a summary.",
        _ => $"{without} {Plural(without)} {(without == 1 ? "has" : "have")} no summary.",
    };

    private static string Plural(int count) => count == 1 ? "recording" : "recordings";
}
