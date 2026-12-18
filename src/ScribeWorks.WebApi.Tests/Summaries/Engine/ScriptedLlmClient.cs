using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Tests.Summaries.Engine;

// A scripted ILlmClient for driving the engine, which has no HTTP surface of its own. As an IRoutedCompletion it answers every
// call with the route's primary model.
public sealed class ScriptedLlmClient(Func<IReadOnlyList<LlmMessage>, int, string> reply) : ILlmClient, IRoutedCompletion
{
    private readonly List<IReadOnlyList<LlmMessage>> calls = [];

    public IReadOnlyList<IReadOnlyList<LlmMessage>> Calls => calls;

    public Task<LlmReply> CompleteAsync(LlmEndpoint endpoint, IReadOnlyList<LlmMessage> messages, CancellationToken cancellationToken)
    {
        calls.Add(messages);
        return Task.FromResult(new LlmReply(reply(messages, Calls.Count), new LlmUsage(0, 0, null)));
    }

    public async Task<RoutedReply> CompleteAsync(TaskRoute route, LlmRun run, IReadOnlyList<LlmMessage> messages, CancellationToken cancellationToken)
    {
        var answer = await CompleteAsync(route.Primary.Endpoint, messages, cancellationToken);
        return new RoutedReply(answer.Text, route.Primary, false, answer.Usage);
    }

    // The engine never hears audio, so there is nothing to script.
    public Task<LlmTranscript> TranscribeAsync(LlmEndpoint endpoint, ReadOnlyMemory<byte> wav, string? language, CancellationToken cancellationToken)
        => throw new NotSupportedException();

    public Task<IReadOnlyList<string>> ListModelsAsync(LlmEndpoint endpoint, CancellationToken cancellationToken)
        => Task.FromResult<IReadOnlyList<string>>([]);
}
