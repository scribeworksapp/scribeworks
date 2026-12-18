using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Ai.Routing;

public interface IRoutedTranscription
{
    // Sends one clip to the task's primary model, or to its fallback when the provider itself fails. Throws LlmFailureException.
    Task<RoutedTranscript> TranscribeAsync(TaskRoute route, LlmRun run, ReadOnlyMemory<byte> wav, string? language, CancellationToken cancellationToken);
}

public sealed record RoutedTranscript(LlmTranscript Transcript, RoutedModel Model, bool ByFallback);
