using System.Text.Json.Serialization;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>
/// The phone's guess at which speaker is its owner (C5, C6): the speaker number, the match score (-1 to 1) and the sha256 of the
/// voice model that made it, in lower-case hex. It carries no voice print.
/// </summary>
public record PhoneOwnerHint(
    [property: JsonRequired] int Number,
    [property: JsonRequired] double Score,
    [param: PhoneRequired] string? ModelSha);
