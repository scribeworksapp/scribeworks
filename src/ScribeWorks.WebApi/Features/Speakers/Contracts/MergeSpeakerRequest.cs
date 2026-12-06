namespace ScribeWorks.WebApi.Features.Speakers.Contracts;

/// <summary>
/// POST /api/recordings/{id}/speakers/{speakerId}/merge (K3). 400 invalid_request when the target is missing, is the speaker
/// itself or is not in this recording. No validation attribute: the service answers the contract's { "error": "invalid_request" }.
/// </summary>
public record MergeSpeakerRequest(Guid? IntoSpeakerId);
