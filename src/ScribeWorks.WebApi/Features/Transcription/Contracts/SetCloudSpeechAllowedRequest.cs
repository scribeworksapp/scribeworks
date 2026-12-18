using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Transcription.Contracts;

/// <summary>PUT /api/admin/transcription/cloud-allowed (K7).</summary>
public record SetCloudSpeechAllowedRequest([property: JsonRequired] bool Allowed);
