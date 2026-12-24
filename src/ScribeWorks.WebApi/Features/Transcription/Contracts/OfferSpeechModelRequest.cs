using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Transcription.Contracts;

/// <summary>PUT /api/admin/transcription/offer (K7). Ref is a K2 string.</summary>
public record OfferSpeechModelRequest([param: Required] string Ref, [property: JsonRequired] bool Offered);
