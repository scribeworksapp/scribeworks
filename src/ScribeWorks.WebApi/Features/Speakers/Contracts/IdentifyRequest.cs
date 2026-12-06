namespace ScribeWorks.WebApi.Features.Speakers.Contracts;

/// <summary>POST /api/recordings/{id}/speakers/identify (K3). KeepFixes keeps names and hand fixes; ExpectedSpeakers (1 to 50) is optional.</summary>
// Both fields are nullable and carry no validation attributes, so a missing or out-of-range value reaches SpeakerReplies,
// which answers K3's { "error": "invalid_request" }; a validation attribute would make the framework answer with its own
// problem-details 400 instead.
public record IdentifyRequest(bool? KeepFixes, int? ExpectedSpeakers);
