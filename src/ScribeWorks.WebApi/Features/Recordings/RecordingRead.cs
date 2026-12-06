using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Recordings;

/// <summary>A recording the caller may read, and whether they own it (otherwise they are a viewer).</summary>
public record RecordingRead(Recording Recording, bool IsOwner);
