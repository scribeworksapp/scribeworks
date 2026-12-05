namespace ScribeWorks.WebApi.Features.Live;

// A recording's owner should drop it from what they show. Not sealed: System.Text.Json refuses polymorphism on sealed
// types.
public record RecordingDeleted(Guid RecordingId) : LiveEvent;
