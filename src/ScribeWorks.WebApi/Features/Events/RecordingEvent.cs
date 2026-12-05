namespace ScribeWorks.WebApi.Features.Events;

// Something that happened to a recording (contract H1). Ids only: an outlet reads anything else it needs itself.
// ActorId is who did it, when that is not the owner's own upload (a delete).
public sealed record RecordingEvent(
    string Id,
    string Type,
    DateTimeOffset OccurredAt,
    Guid RecordingId,
    Guid OwnerId,
    Guid? ActorId,
    IReadOnlyDictionary<string, string> Data);
