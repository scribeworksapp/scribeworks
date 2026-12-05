using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Tests.Summaries.Pipeline;

// A test double for ILlmSettings: the queue reads it for every upload, so a test changes it between recordings.
public sealed class FakeLlmSettings : ILlmSettings
{
    public static readonly LlmEndpoint Endpoint = new("http://localhost:11434/v1", null, "test-model", 8192);

    public LlmSetup Setup { get; set; } = Ready();

    public static LlmSetup Ready() => new(Endpoint, true, SummaryMode.Detect, null);

    public Task<LlmSetup> GetAsync(CancellationToken cancellationToken) => Task.FromResult(Setup);
}
