using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Tests.Summaries.Engine;

// A scripted ILlmClient for driving the engine, which has no HTTP surface of its own.
public sealed class ScriptedLlmClient(Func<IReadOnlyList<LlmMessage>, int, string> reply) : ILlmClient
{
    private readonly List<IReadOnlyList<LlmMessage>> calls = [];

    public IReadOnlyList<IReadOnlyList<LlmMessage>> Calls => calls;

    public Task<LlmReply> CompleteAsync(LlmEndpoint endpoint, IReadOnlyList<LlmMessage> messages, CancellationToken cancellationToken)
    {
        calls.Add(messages);
        return Task.FromResult(new LlmReply(reply(messages, Calls.Count), new LlmUsage(0, 0, null)));
    }

    public Task<IReadOnlyList<string>> ListModelsAsync(LlmEndpoint endpoint, CancellationToken cancellationToken)
        => Task.FromResult<IReadOnlyList<string>>([]);
}
