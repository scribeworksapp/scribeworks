using ScribeWorks.WebApi.Features.Cleanup;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Summaries;

namespace ScribeWorks.WebApi.Tests.Transcription.Jobs;

// What a run asked for downstream: summary and clean-up jobs and the events it raised, in order.
public sealed class CapturedJobs : ISummaryQueue, ICleanupQueue, IEventOutlet
{
    private readonly object _lock = new();
    private readonly List<SummaryJob> _summaries = [];
    private readonly List<CleanupJob> _cleanups = [];
    private readonly List<RecordingEvent> _events = [];

    public string Name => "captured-jobs";

    public IReadOnlyList<SummaryJob> Summaries => Copy(_summaries);

    public IReadOnlyList<CleanupJob> Cleanups => Copy(_cleanups);

    public IReadOnlyList<RecordingEvent> Events => Copy(_events);

    public void Clear()
    {
        lock (_lock)
        {
            _summaries.Clear();
            _cleanups.Clear();
            _events.Clear();
        }
    }

    public Task EnqueueAsync(SummaryJob job) => Add(_summaries, job);

    public Task EnqueueAsync(CleanupJob job) => Add(_cleanups, job);

    public Task CancelBackfillAsync() => Task.CompletedTask;

    public Task HandleAsync(RecordingEvent e, CancellationToken ct) => Add(_events, e);

    private Task Add<T>(List<T> list, T item)
    {
        lock (_lock)
        {
            list.Add(item);
        }

        return Task.CompletedTask;
    }

    private IReadOnlyList<T> Copy<T>(List<T> list)
    {
        lock (_lock)
        {
            return [.. list];
        }
    }
}
