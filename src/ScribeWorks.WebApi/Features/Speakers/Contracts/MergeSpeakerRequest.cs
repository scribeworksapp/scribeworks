using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Speakers.Contracts;

/// <summary>POST /api/recordings/{id}/speakers/{speakerId}/merge (K3). 400 invalid_request when it is the speaker itself or not in this recording.</summary>
public record MergeSpeakerRequest([property: JsonRequired] Guid IntoSpeakerId);
