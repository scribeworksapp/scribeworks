namespace ScribeWorks.WebApi.Features.Speakers.Contracts;

/// <summary>
/// PATCH /api/recordings/{id}/speakers/{speakerId} (K3). A null name goes back to "Speaker N". The length is checked in the
/// service, which answers { "error": "invalid_request" }; a validation attribute would make the framework answer with its own body.
/// </summary>
public record RenameSpeakerRequest(string? Name);
