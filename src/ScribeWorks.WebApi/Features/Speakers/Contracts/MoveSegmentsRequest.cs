using System.ComponentModel.DataAnnotations;

namespace ScribeWorks.WebApi.Features.Speakers.Contracts;

/// <summary>POST /api/recordings/{id}/segments/move (K3). A null ToSpeakerId makes a new speaker.</summary>
public record MoveSegmentsRequest(
    [param: Required, MinLength(1)] IReadOnlyList<int> Indexes,
    Guid? ToSpeakerId);
