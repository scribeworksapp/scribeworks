namespace ScribeWorks.WebApi.Features.Ai.Routing;

// USD per million tokens, as the provider lists them.
public sealed record ModelPrices(decimal InputPerMillion, decimal OutputPerMillion);
