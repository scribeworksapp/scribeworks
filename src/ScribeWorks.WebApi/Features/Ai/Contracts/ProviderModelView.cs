namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>One model a provider offers, as listed on the provider.</summary>
public record ProviderModelView(string ModelId, string Label, int? ContextTokens, string ContextLabel, bool Enabled, bool Splits);
