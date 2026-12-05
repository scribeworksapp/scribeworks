namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// What a good fetch token points at: one recording's transcript or audio.
public sealed record FetchTarget(string Kind, Guid RecordingId);
