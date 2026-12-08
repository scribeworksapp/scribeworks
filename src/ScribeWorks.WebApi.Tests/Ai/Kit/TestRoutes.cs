using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Tests.Ai.Kit;

// Routes and runs for tests that drive an engine directly: the endpoint as a cloud model of the "From setup" provider.
public static class TestRoutes
{
    public static RoutedModel Model(LlmEndpoint endpoint, ModelWhere where = ModelWhere.Cloud, Guid? providerId = null)
        => new(
            new ModelRef(providerId ?? LlmProviders.FROM_SETUP_ID, endpoint.Model),
            endpoint with { ProviderId = providerId ?? LlmProviders.FROM_SETUP_ID },
            ProviderKind.Custom,
            where,
            LlmProviders.FROM_SETUP_NAME,
            endpoint.Model,
            null);

    public static TaskRoute To(LlmEndpoint endpoint, LlmTask task = LlmTask.Summary, LlmEndpoint? fallback = null)
        => new(task, Model(endpoint), fallback == null ? null : Model(fallback, providerId: Guid.NewGuid()));

    public static LlmRun Run(LlmTask task = LlmTask.Summary, LlmCallKind kind = LlmCallKind.Run)
        => new(Guid.NewGuid(), null, task, kind, null);
}
