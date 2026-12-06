namespace ScribeWorks.WebApi.Features.Speakers.Contracts;

// POST /api/recordings/{id}/segments/move (K3). A null ToSpeakerId makes a new speaker. Every field is nullable and carries no
// validation attribute, so a bad body reaches the service, which answers the contract's { "error": "invalid_request" }.
public record MoveSegmentsRequest(IReadOnlyList<int>? Indexes, Guid? ToSpeakerId);
