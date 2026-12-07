namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>The reply to Find models (W7).</summary>
public record DiscoveryView(string ServerLabel, string Summary, string Hint, IReadOnlyList<DiscoveredModelView> Models);
