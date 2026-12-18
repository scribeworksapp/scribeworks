namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>POST /api/recordings/{id}/transcription (K4). Model null means the recording's own model, else the server default.</summary>
public record TranscribeOnServerRequest(string? Model);
