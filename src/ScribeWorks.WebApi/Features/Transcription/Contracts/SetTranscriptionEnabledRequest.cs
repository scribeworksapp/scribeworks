using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Transcription.Contracts;

/// <summary>PUT /api/admin/transcription/enabled (K7).</summary>
public record SetTranscriptionEnabledRequest([property: JsonRequired] bool Enabled);
