namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// What a good fetch token points at: one recording's transcript or audio. ForAgent is true for a link get_audio_link issued.
public sealed record FetchTarget(string Kind, Guid RecordingId, bool ForAgent = false);
