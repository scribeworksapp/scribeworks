using System.Threading.Channels;
using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Cleanup.Pipeline;

// What the worker is woken with: a recording, and the failed part to retry when the job is a retry of one part.
public readonly record struct CleanupWorkItem(Guid RecordingId, int? PartIndex);

// The in-memory side of the queue: a channel that wakes the worker, and a count of items not yet dealt with. The rows hold the
// state, so a restart rebuilds the channel from them (CleanupRecovery); only a part retry's part index lives here alone, so a
// retry cut off by a restart runs again as a full clean-up. The lock serialises every write to the queue's rows.
[RegisterSingleton]
public sealed class CleanupWork
{
    private readonly Channel<CleanupWorkItem> _channel = Channel.CreateUnbounded<CleanupWorkItem>(new UnboundedChannelOptions { SingleReader = true });
    private readonly object _gate = new();
    private readonly List<TaskCompletionSource> _idleWaiters = [];
    private int _pending;

    public SemaphoreSlim RowsLock { get; } = new(1, 1);

    public ChannelReader<CleanupWorkItem> Reader => _channel.Reader;

    public void Send(CleanupWorkItem item)
    {
        lock (_gate)
        {
            _pending++;
        }
        _channel.Writer.TryWrite(item);
    }

    // Called by the worker once it has dealt with an item, run or skipped.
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

    // Completes when every item sent so far has been dealt with.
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
