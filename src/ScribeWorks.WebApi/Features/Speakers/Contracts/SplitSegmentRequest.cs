namespace ScribeWorks.WebApi.Features.Speakers.Contracts;

// POST /api/recordings/{id}/segments/{index}/split (K3). AtChar is the start of a word inside the text (400 otherwise). A null
// ToSpeakerId gives the second part a new speaker. AtChar is nullable and carries no validation attribute, so a missing or bad
// value reaches the service, which answers the contract's { "error": "invalid_request" }.
public record SplitSegmentRequest(int? AtChar, Guid? ToSpeakerId);
