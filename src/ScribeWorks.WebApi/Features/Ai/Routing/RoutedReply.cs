using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Ai.Routing;

public sealed record RoutedReply(string Text, RoutedModel MadeBy, bool ByFallback, LlmUsage Usage);
