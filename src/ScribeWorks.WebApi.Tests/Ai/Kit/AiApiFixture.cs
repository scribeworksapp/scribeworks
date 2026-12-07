using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Ai.Kit;

// A host for the AI features: the "llm" socket is a FakeLlmHandler (one factory per test class, so the stub is per class), and
// Ai seeds providers, models, task settings and calls. Fixtures that need SCRIBEWORKS_LLM_* set override ExtraConfig.
public abstract class AiApiFixture : ApiTestFixture
{
    protected FakeLlmHandler Llm { get; } = new();

    protected AiKit Ai => new(Factory.Services, Clock);

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new() { ["llm"] = Llm };

    [SetUp]
    public void ResetFakeLlm()
    {
        Llm.ClearRequests();
        Llm.RespondOk(AiKit.DEFAULT_MODEL_ID);
    }
}
