using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Speakers.Contracts;

/// <summary>
/// POST /api/recordings/{id}/segments/{index}/split (K3). AtChar is the start of a word inside the text (400 otherwise).
/// A null ToSpeakerId gives the second part a new speaker.
/// </summary>
public record SplitSegmentRequest(
    [property: JsonRequired] [param: Range(0, int.MaxValue)] int AtChar,
    Guid? ToSpeakerId);
