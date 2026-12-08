using System.Collections.Concurrent;
using System.Threading.Channels;
using ScribeWorks.WebApi.Features.Cleanup.Engine;

namespace ScribeWorks.WebApi.Tests.Cleanup.Pipeline;

// A test double for ICleanupEngine. It records every input, answers with Script (default: each segment unchanged, one part),
// and Hold() makes calls wait until Release(); Started tells a test a call has begun, so tests never sleep.
public sealed class FakeCleanupEngine : ICleanupEngine
{
    private readonly ConcurrentQueue<CleanupInput> _inputs = new();
    private readonly Channel<int> _started = Channel.CreateUnbounded<int>();
    private volatile TaskCompletionSource _gate = Open();

    public IReadOnlyList<CleanupInput> Inputs => [.. _inputs];

    public Func<CleanupInput, CleanupOutput>? Script { get; set; }

    public void Reset()
    {
        _inputs.Clear();
        Script = null;
        Release();
        while (_started.Reader.TryRead(out _))
        {
            Interlocked.MemoryBarrier();
        }
    }

    public void Hold() => _gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

    public void Release() => _gate.TrySetResult();

    public async Task WaitStartedAsync() => await _started.Reader.ReadAsync();

    public async Task<CleanupOutput> CleanAsync(CleanupInput input, IProgress<CleanupProgress> progress, CancellationToken cancellationToken)
    {
        _inputs.Enqueue(input);
        await _started.Writer.WriteAsync(1, cancellationToken);
        await _gate.Task;
        progress.Report(new CleanupProgress(1, 1));
        return Script?.Invoke(input)
            ?? new CleanupOutput([.. input.Segments.Select(s => new CleanSegmentResult(s.Index, s.Text, false, false, []))], [], 0, 0, 0, 0, input.Route.Primary, false);
    }

    private static TaskCompletionSource Open()
    {
        var gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        gate.SetResult();
        return gate;
    }
}
