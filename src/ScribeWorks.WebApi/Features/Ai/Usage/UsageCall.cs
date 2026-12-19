using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Features.Ai.Usage;

// One LlmCall as the report reads it, with the person it counts for: the owner of its recording, else whoever made the call.
public sealed record UsageCall(
    DateTimeOffset At,
    Guid? RecordingId,
    Guid? PersonId,
    LlmTask Task,
    LlmCallKind Kind,
    Guid ProviderId,
    string ProviderName,
    string ModelId,
    string ModelLabel,
    ModelWhere Where,
    int InputTokens,
    int OutputTokens,
    decimal? CostUsd,
    CostSource CostSource,
    bool ByFallback,
    long? AudioMs)
{
    public long Tokens => (long)InputTokens + OutputTokens;

    // A call whose provider reported no cost has an unknown cost, which is not the same as a free one.
    public bool CostKnown => CostUsd != null && CostSource != CostSource.Unknown;
}
