using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Ai.Routing;

// When a task may leave its primary model (D6, D20). A local primary never falls back to a cloud model, so nothing leaves the
// network. Only a failure of the provider itself counts: timeouts, rate limits, server errors and bad answers go through the
// retries the summary and clean-up runs already have.
public static class FallbackRule
{
    public static RoutedModel? AllowedFallback(TaskRoute route) =>
        route.Fallback != null && !(route.Primary.Where == ModelWhere.Local && route.Fallback.Where == ModelWhere.Cloud)
            ? route.Fallback
            : null;

    public static bool IsProviderLevel(LlmFailureKind kind) =>
        kind is LlmFailureKind.Unreachable or LlmFailureKind.Unauthorized or LlmFailureKind.NoCredit or LlmFailureKind.ModelNotFound;
}
