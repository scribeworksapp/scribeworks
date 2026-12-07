using System.Collections.Concurrent;
using ScribeWorks.WebApi.Features.Events;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// A test double for IRecordingEvents that keeps what was raised, for tests of the producers (the webhook journeys use the real bus).
public sealed class CapturingRecordingEvents : IRecordingEvents
{
    private readonly ConcurrentQueue<Raised> _raised = new();

    public IReadOnlyList<Raised> All => [.. _raised];

    public Task RaiseAsync(string type, Guid recordingId, Guid ownerId, Guid? actorId = null, IReadOnlyDictionary<string, string>? data = null)
    {
        _raised.Enqueue(new Raised(type, recordingId, ownerId, actorId, data ?? new Dictionary<string, string>()));
        return Task.CompletedTask;
    }

    public sealed record Raised(string Type, Guid RecordingId, Guid OwnerId, Guid? ActorId, IReadOnlyDictionary<string, string> Data);
}
