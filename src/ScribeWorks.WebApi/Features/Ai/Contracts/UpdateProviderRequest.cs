namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>PUT /api/settings/ai/providers/{id} (L3). A null ApiKey keeps the stored key.</summary>
public record UpdateProviderRequest(string Name, string BaseUrl, string? ApiKey, string Where, IReadOnlyList<ProviderModelInput> Models);
