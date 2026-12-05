#pragma warning disable S1135 // The TODO below is the marker for the task that replaces this stub.
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Summaries.Stubs;

// TODO: replace with the client that talks to the OpenAI-compatible endpoint over the named client "llm".
[RegisterSingleton(For = typeof(ILlmClient))]
public sealed class StubLlmClient : ILlmClient
{
    public Task<string> CompleteAsync(LlmEndpoint endpoint, IReadOnlyList<LlmMessage> messages, CancellationToken cancellationToken)
        => Task.FromResult("Stub answer.");

    public Task<IReadOnlyList<string>> ListModelsAsync(LlmEndpoint endpoint, CancellationToken cancellationToken)
        => Task.FromResult<IReadOnlyList<string>>([endpoint.Model]);
}
