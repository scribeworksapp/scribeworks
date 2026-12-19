using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Transcription.Contracts;

/// <summary>POST /api/admin/transcription/cloud (K7).</summary>
public record AddCloudSpeechModelRequest([property: JsonRequired] Guid ProviderId, [param: Required] string ModelId);
