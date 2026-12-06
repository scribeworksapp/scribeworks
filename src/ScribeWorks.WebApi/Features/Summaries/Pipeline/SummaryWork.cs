using System.Threading.Channels;
using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Summaries.Pipeline;

// The in-memory side of the queue: a channel of recording ids that wakes the worker, and a count of ids not yet dealt with.
// The order lives in the summary rows (QueuedAt), so it survives a restart; the channel is rebuilt from them by SummaryRecovery.
// The lock serialises every write to the queue's rows (enqueue, cancel, pick, finish), so positions are never renumbered twice at once.
[RegisterSingleton]
public sealed class SummaryWork
{
    private readonly Channel<Guid> _channel = Channel.CreateUnbounded<Guid>(new UnboundedChannelOptions { SingleReader = true });
    private readonly object _gate = new();
    private readonly List<TaskCompletionSource> _idleWaiters = [];
    private int _pending;

    public SemaphoreSlim RowsLock { get; } = new(1, 1);

    public ChannelReader<Guid> Reader => _channel.Reader;

    public void Send(Guid recordingId)
    {
        lock (_gate)
        {
            _pending++;
        }
        _channel.Writer.TryWrite(recordingId);
    }

    // Called by the worker once it has dealt with an id, run or skipped.
    public void Done()
    {
        List<TaskCompletionSource> release = [];
        lock (_gate)
        {
            _pending--;
            if (_pending == 0)
            {
                release.AddRange(_idleWaiters);
                _idleWaiters.Clear();
            }
        }
        foreach (var waiter in release)
        {
            waiter.TrySetResult();
        }
    }

    // Completes when every id sent so far has been dealt with.
    public Task WhenIdleAsync()
    {
        lock (_gate)
        {
            if (_pending == 0)
            {
                return Task.CompletedTask;
            }
            var waiter = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            _idleWaiters.Add(waiter);
            return waiter.Task;
        }
    }
}
