using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Features.Ai.Data;

// One call to a model, written once it ends. A record of what happened, so it holds no foreign keys: names and labels are
// copied, because the provider or model may be renamed or removed later. Never holds text or a key.
public class LlmCall
{
    public Guid Id { get; set; }

    // Groups the calls of one job run (every part, the Detect stage, a retry).
    public Guid RunId { get; set; }

    public Guid? RecordingId { get; set; }

    public LlmTask Task { get; set; }

    public LlmCallKind Kind { get; set; }

    public Guid? UserId { get; set; }

    public Guid ProviderId { get; set; }

    public required string ModelId { get; set; }

    public required string ProviderName { get; set; }

    public required string ModelLabel { get; set; }

    public ModelWhere Where { get; set; }

    public int InputTokens { get; set; }

    public int OutputTokens { get; set; }

    // Audio time of a transcription call, in ms. Null for a call that sends text.
    public long? AudioMs { get; set; }

    public decimal? CostUsd { get; set; }

    public CostSource CostSource { get; set; }

    public bool ByFallback { get; set; }

    public DateTimeOffset At { get; set; }
}
