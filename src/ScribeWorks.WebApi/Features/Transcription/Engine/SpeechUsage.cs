using ScribeWorks.WebApi.Features.Ai.Data;

namespace ScribeWorks.WebApi.Features.Transcription.Engine;

// What a session used: the audio it heard and, for a cloud model, what it cost.
public sealed record SpeechUsage(long AudioMs, decimal? CostUsd, CostSource CostSource);
