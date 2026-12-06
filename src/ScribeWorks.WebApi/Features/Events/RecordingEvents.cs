using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Events;

// What producers call, after their change is saved (contract H1).
public interface IRecordingEvents
{
    Task RaiseAsync(string type, Guid recordingId, Guid ownerId, Guid? actorId = null, IReadOnlyDictionary<string, string>? data = null);
}

[RegisterSingleton(For = typeof(IRecordingEvents))]
public sealed class RecordingEvents(IEventBus bus, TimeProvider clock) : IRecordingEvents
{
    public async Task RaiseAsync(string type, Guid recordingId, Guid ownerId, Guid? actorId = null, IReadOnlyDictionary<string, string>? data = null)
    {
        var now = clock.GetUtcNow();
        await bus.PublishAsync(new RecordingEvent(EventIds.New(now), type, now, recordingId, ownerId, actorId, data ?? new Dictionary<string, string>()));
    }
}
