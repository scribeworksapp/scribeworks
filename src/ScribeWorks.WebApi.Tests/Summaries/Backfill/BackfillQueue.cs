using System.Collections.Concurrent;
using ScribeWorks.WebApi.Features.Summaries;

namespace ScribeWorks.WebApi.Tests.Summaries.Backfill;

// A test double for ISummaryQueue: remembers what was enqueued and how often the backfill was cancelled.
public sealed class BackfillQueue : ISummaryQueue
{
    private readonly ConcurrentQueue<SummaryJob> _jobs = new();

    private int _cancels;

    public IReadOnlyList<SummaryJob> Jobs => [.. _jobs];

    public int Cancels => _cancels;

    public Task EnqueueAsync(SummaryJob job)
    {
        _jobs.Enqueue(job);
        return Task.CompletedTask;
    }

    public Task CancelBackfillAsync()
    {
        Interlocked.Increment(ref _cancels);
        return Task.CompletedTask;
    }

    public void Clear()
    {
        _jobs.Clear();
        Interlocked.Exchange(ref _cancels, 0);
    }
}
