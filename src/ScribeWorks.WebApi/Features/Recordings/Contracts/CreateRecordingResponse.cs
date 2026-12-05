namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>201 when new, 200 when the same source kind and external id already exists.</summary>
public record CreateRecordingResponse(Guid Id, bool HasAudio);
