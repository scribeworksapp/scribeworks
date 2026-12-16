using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Corrections.Contracts;

/// <summary>PUT /api/settings/improve-transcription (C2): join or leave.</summary>
public record SetImproveTranscriptionRequest([property: JsonRequired] bool Joined);
