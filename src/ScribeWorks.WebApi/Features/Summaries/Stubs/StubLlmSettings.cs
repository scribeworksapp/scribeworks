#pragma warning disable S1135 // The TODO below is the marker for the task that replaces this stub.
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Summaries.Stubs;

// TODO: replace with settings that read the environment variables over the LlmSettings row.
[RegisterSingleton(For = typeof(ILlmSettings))]
public sealed class StubLlmSettings : ILlmSettings
{
    public Task<LlmSetup> GetAsync(CancellationToken cancellationToken)
        => Task.FromResult(new LlmSetup(null, true, SummaryMode.Detect, null));
}
