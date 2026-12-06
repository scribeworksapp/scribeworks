using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;

namespace ScribeWorks.WebApi.Features.Summaries.Pipeline;

// Works out each waiting summary's place in the queue. A job counts as running from the moment the worker picks it (StartedAt),
// even before the runner moves its state on. Position is 1 + the jobs ahead, running one included, so the card can say
// "Waiting for <Position - 1> other summaries". A summary that is running or finished has no position.
public static class SummaryPositions
{
    public static bool IsRunning(Summary summary) =>
        summary.State is SummaryState.Detecting or SummaryState.Summarising or SummaryState.Combining
        || (summary.State == SummaryState.Queued && summary.StartedAt != null);

    // Saves the new positions. Call with the queue's lock held.
    public static async Task RenumberAsync(AppDbContext db, CancellationToken cancellationToken)
    {
        var open = await db.Summaries
            .Where(s => s.State == SummaryState.Queued || s.State == SummaryState.Detecting || s.State == SummaryState.Summarising || s.State == SummaryState.Combining)
            .ToListAsync(cancellationToken);
        var ahead = open.Count(IsRunning);
        foreach (var summary in open.Where(IsRunning))
        {
            summary.Position = null;
        }
        var waiting = open.Where(s => !IsRunning(s)).OrderBy(s => s.QueuedAt).ThenBy(s => s.RecordingId).ToList();
        for (var i = 0; i < waiting.Count; i++)
        {
            waiting[i].Position = ahead + i + 1;
        }
        await db.SaveChangesAsync(cancellationToken);
    }
}
