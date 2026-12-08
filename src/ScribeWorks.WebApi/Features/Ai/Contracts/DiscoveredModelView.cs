namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>A model found on a local server by Find models (W7).</summary>
public record DiscoveredModelView(
    string ModelId,
    string SizeLabel,
    int ContextTokens,
    string ContextLabel,
    bool CanChat,
    bool Splits,
    string? Note);
