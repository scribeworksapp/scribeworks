using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Features.Ai.Usage;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Ai.Kit;

// A host for the AI features: the "llm" socket is a FakeLlmHandler (one factory per test class, so the stub is per class), and
// Ai seeds providers, models, task settings and calls, and UsageSpy keeps every call the server logs as usage. Fixtures that need
// SCRIBEWORKS_LLM_* set override ExtraConfig; one that overrides ConfigureTestServices calls the base first.
public abstract class AiApiFixture : ApiTestFixture
{
    protected FakeLlmHandler Llm { get; } = new();

    protected RecordingLlmUsageLog UsageSpy { get; } = new();

    protected AiKit Ai => new(Factory.Services, Clock);

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new() { ["llm"] = Llm };

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.RemoveAll<ILlmUsageLog>();
        services.AddSingleton<ILlmUsageLog>(UsageSpy);
    };

    [SetUp]
    public void ResetFakeLlm()
    {
        Llm.ClearRequests();
        UsageSpy.Clear();
        Llm.RespondOk(AiKit.DEFAULT_MODEL_ID);
    }
}
