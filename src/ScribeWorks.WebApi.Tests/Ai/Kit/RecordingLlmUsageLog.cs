using System.Collections.Concurrent;
using ScribeWorks.WebApi.Features.Ai.Usage;

namespace ScribeWorks.WebApi.Tests.Ai.Kit;

// The usage log in tests: keeps every call it is given, in order, so a test can say what a job recorded.
public sealed class RecordingLlmUsageLog : ILlmUsageLog
{
    private readonly ConcurrentQueue<LlmCallRecord> _calls = new();

    public IReadOnlyList<LlmCallRecord> Calls => [.. _calls];

    public void Clear() => _calls.Clear();

    public Task RecordAsync(LlmCallRecord call, CancellationToken cancellationToken)
    {
        _calls.Enqueue(call);
        return Task.CompletedTask;
    }
}
