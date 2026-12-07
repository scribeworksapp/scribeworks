namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>A model an admin ticked (or typed) when adding or editing a provider. Prices are optional; without them the model shows tokens but no cost.</summary>
public record ProviderModelInput(string ModelId, int? ContextTokens, decimal? PriceInPerMillion, decimal? PriceOutPerMillion);
