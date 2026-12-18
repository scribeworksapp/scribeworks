using System.ComponentModel.DataAnnotations;

namespace ScribeWorks.WebApi.Features.Transcription.Contracts;

/// <summary>PUT /api/admin/transcription/default (K7). The model must be offered.</summary>
public record SetDefaultSpeechModelRequest([param: Required] string Ref);
