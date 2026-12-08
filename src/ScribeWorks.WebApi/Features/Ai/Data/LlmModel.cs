namespace ScribeWorks.WebApi.Features.Ai.Data;

// A model a provider offers, keyed by (ProviderId, ModelId). Prices are USD per million tokens; null when not known (local).
// GoneAt is set when a refresh no longer lists the model.
public class LlmModel
{
    public Guid ProviderId { get; set; }

    public required string ModelId { get; set; }

    public required string Label { get; set; }

    public int ContextTokens { get; set; }

    public decimal? PriceInPerMillion { get; set; }

    public decimal? PriceOutPerMillion { get; set; }

    public long? SizeBytes { get; set; }

    public bool CanChat { get; set; } = true;

    public bool Enabled { get; set; } = true;

    public bool HasZdrHost { get; set; }

    public DateTimeOffset LastSeenAt { get; set; }

    public DateTimeOffset? GoneAt { get; set; }
}
