using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Corrections.Contracts;

/// <summary>The 409 body for line_changed (S3): the error code in the usual "error" key, and the line as it reads now.</summary>
public record LineChangedResponse([property: JsonPropertyName("error")] string Error, string CurrentText);
