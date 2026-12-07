using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Ai.Routing;

public interface IRoutedCompletion
{
    // One call. Throws LlmFailureException (with ProviderId) as ILlmClient does.
    Task<RoutedReply> CompleteAsync(TaskRoute route, LlmRun run, IReadOnlyList<LlmMessage> messages, CancellationToken cancellationToken);
}
