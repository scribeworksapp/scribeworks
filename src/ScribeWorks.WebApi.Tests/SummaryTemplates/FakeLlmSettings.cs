using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Tests.SummaryTemplates;

// A test double for the settings behind Try it: set up (an example endpoint) until a test says otherwise.
public sealed class FakeLlmSettings : ILlmSettings
{
    public LlmSetup Setup { get; set; } = SetUp;

    public static LlmSetup SetUp { get; } = new(new LlmEndpoint("https://openrouter.ai/api/v1", null, "llama3.1:8b", 8192), true, SummaryMode.Detect, null);

    public static LlmSetup NotSetUp { get; } = new(null, true, SummaryMode.Detect, null);

    public Task<LlmSetup> GetAsync(CancellationToken cancellationToken) => Task.FromResult(Setup);
}
