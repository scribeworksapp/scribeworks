namespace ScribeWorks.WebApi.Features.Live;

// A recording's owner should re-read it: uploaded, renamed, or a transcript arrived. Not sealed: System.Text.Json refuses
// polymorphism on sealed types.
public record RecordingChanged(Guid RecordingId) : LiveEvent;
