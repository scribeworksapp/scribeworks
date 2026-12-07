using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Ai.Usage;

public sealed record LlmCallRecord(LlmRun Run, RoutedModel Model, LlmUsage Usage, bool ByFallback, DateTimeOffset At);
