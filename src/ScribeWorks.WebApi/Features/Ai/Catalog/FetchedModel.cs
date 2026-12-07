namespace ScribeWorks.WebApi.Features.Ai.Catalog;

// One model as a provider lists it. Prices are USD per million tokens; null when the provider gives none.
public sealed record FetchedModel(string Id, string Label, int? ContextTokens, decimal? PriceInPerMillion, decimal? PriceOutPerMillion, bool CanChat = true);
