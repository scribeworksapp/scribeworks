using System.Collections.Concurrent;
using ScribeWorks.WebApi.Features.Summaries;

namespace ScribeWorks.WebApi.Tests.Summaries;

// A test double for ISummaryQueue: remembers what was enqueued, so a test can see what the recordings feature asked for.
public class RecordingSummaryQueue : ISummaryQueue
{
    private readonly ConcurrentQueue<SummaryJob> _jobs = new();

    public IReadOnlyList<SummaryJob> Jobs => [.. _jobs];

    public Task EnqueueAsync(SummaryJob job)
    {
        _jobs.Enqueue(job);
        return Task.CompletedTask;
    }

    public Task CancelBackfillAsync() => Task.CompletedTask;
}
