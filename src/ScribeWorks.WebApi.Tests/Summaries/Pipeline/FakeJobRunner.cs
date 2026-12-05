using System.Collections.Concurrent;
using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;

namespace ScribeWorks.WebApi.Tests.Summaries.Pipeline;

// A test double for ISummaryJobRunner. It records the order of the calls and how many ran at once. Hold() makes the next
// calls wait until Release(), and NextStartedAsync tells a test a call has begun, so tests never sleep. Like the real runner,
// a call that finishes leaves its summary Ready (the one place a double writes the row, because the runner is what does).
public sealed class FakeJobRunner : ISummaryJobRunner
{
    private readonly ConcurrentQueue<Guid> _calls = new();
    private readonly ConcurrentDictionary<Guid, bool> _failing = new();
    private readonly Channel<Guid> _started = Channel.CreateUnbounded<Guid>();
    private volatile TaskCompletionSource _gate = Open();
    private int _running;

    public IServiceProvider? Services { get; set; }

    public IReadOnlyList<Guid> Calls => [.. _calls];

    public int MaxConcurrent { get; private set; }

    // Forgets the calls so far. Call it only while the queue is idle.
    public void Reset()
    {
        _calls.Clear();
        _failing.Clear();
        while (_started.Reader.Count > 0 && _started.Reader.TryRead(out _))
        {
            Interlocked.MemoryBarrier();
        }
        MaxConcurrent = 0;
    }

    public void FailOn(Guid recordingId) => _failing[recordingId] = true;

    public void Hold() => _gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

    public void Release() => _gate.TrySetResult();

    public Task<Guid> NextStartedAsync() => _started.Reader.ReadAsync().AsTask();

    public async Task RunAsync(Guid recordingId, CancellationToken cancellationToken)
    {
        var running = Interlocked.Increment(ref _running);
        MaxConcurrent = Math.Max(MaxConcurrent, running);
        _calls.Enqueue(recordingId);
        _started.Writer.TryWrite(recordingId);
        try
        {
            var gate = _gate;
            await using var registration = cancellationToken.Register(() => gate.TrySetCanceled(cancellationToken));
            await gate.Task;
            if (_failing.ContainsKey(recordingId))
            {
                throw new InvalidOperationException("The model said no.");
            }
            await MarkReadyAsync(recordingId);
        }
        finally
        {
            Interlocked.Decrement(ref _running);
        }
    }

    private static TaskCompletionSource Open()
    {
        var gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        gate.SetResult();
        return gate;
    }

    private async Task MarkReadyAsync(Guid recordingId)
    {
        using var scope = Services!.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var summary = await db.Summaries.SingleOrDefaultAsync(s => s.RecordingId == recordingId);
        if (summary != null)
        {
            summary.State = SummaryState.Ready;
            summary.Position = null;
            await db.SaveChangesAsync();
        }
    }
}
