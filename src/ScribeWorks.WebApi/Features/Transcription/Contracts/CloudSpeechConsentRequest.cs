using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Transcription.Contracts;

/// <summary>PUT /api/settings/transcription/consent (K6): the person agrees to send meeting audio to this provider.</summary>
public record CloudSpeechConsentRequest([property: JsonRequired] Guid ProviderId);
