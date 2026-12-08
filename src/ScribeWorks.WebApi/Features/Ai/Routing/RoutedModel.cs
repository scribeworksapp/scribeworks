using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Ai.Routing;

// A model ready to call: its endpoint (key included, never printed) and what the labels and the usage log need to know about it.
public sealed record RoutedModel(
    ModelRef Ref,
    LlmEndpoint Endpoint,
    ProviderKind Kind,
    ModelWhere Where,
    string ProviderName,
    string ModelLabel,
    ModelPrices? Prices);
