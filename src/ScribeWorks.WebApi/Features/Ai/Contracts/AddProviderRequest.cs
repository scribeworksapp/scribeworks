namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>POST /api/settings/ai/providers (L3). Kind is openrouter, local or custom; Where is local or cloud (ignored for openrouter and local).</summary>
public record AddProviderRequest(
    string Kind,
    string Name,
    string BaseUrl,
    string? ApiKey,
    string Where,
    IReadOnlyList<ProviderModelInput> Models);
