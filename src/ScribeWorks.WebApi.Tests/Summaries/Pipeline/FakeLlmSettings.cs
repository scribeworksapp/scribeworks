using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Tests.Summaries.Pipeline;

// A test double for ILlmSettings: whatever the test says is set up.
public sealed class FakeLlmSettings : ILlmSettings
{
    public static readonly LlmEndpoint Endpoint = new("https://example.com/v1", null, "test-model", 8192);

    public LlmSetup Setup { get; set; } = Default();

    public static LlmSetup Default() => new(Endpoint, true, SummaryMode.Detect, null);

    public Task<LlmSetup> GetAsync(CancellationToken cancellationToken) => Task.FromResult(Setup);
}
