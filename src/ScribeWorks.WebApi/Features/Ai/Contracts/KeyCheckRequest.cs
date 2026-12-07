namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>POST /api/settings/ai/openrouter/check (L3). Give a typed key, or the id of a provider whose stored key is checked.</summary>
public record KeyCheckRequest(string? ApiKey, Guid? ProviderId);
