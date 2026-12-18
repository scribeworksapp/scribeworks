using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Usage;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Ai.Routing;

// The speech counterpart of RoutedCompletion, with the same fallback rule, usage record and provider health. A clip is one
// request, so there is no run to remember on the fallback: each clip tries the primary first.
[RegisterSingleton(For = typeof(IRoutedTranscription))]
public sealed class RoutedTranscription(ILlmClient client, ILlmUsageLog usage, IProviderHealth health, TimeProvider clock) : IRoutedTranscription
{
    public async Task<RoutedTranscript> TranscribeAsync(TaskRoute route, LlmRun run, ReadOnlyMemory<byte> wav, string? language, CancellationToken cancellationToken)
    {
        var fallback = FallbackRule.AllowedFallback(route);
        try
        {
            return await CallAsync(route.Primary, false, run, wav, language, cancellationToken);
        }
        catch (LlmFailureException failure) when (fallback != null && FallbackRule.IsProviderLevel(failure.Failure.Kind))
        {
            return await CallAsync(fallback, true, run, wav, language, cancellationToken);
        }
    }

    private async Task<RoutedTranscript> CallAsync(RoutedModel model, bool byFallback, LlmRun run, ReadOnlyMemory<byte> wav, string? language, CancellationToken cancellationToken)
    {
        LlmTranscript transcript;
        try
        {
            transcript = await client.TranscribeAsync(model.Endpoint, wav, language, cancellationToken);
        }
        catch (LlmFailureException failure)
        {
            if (StatusOf(failure.Failure.Kind) is { } status)
            {
                await health.ReportAsync(model.Ref.ProviderId, status, cancellationToken);
            }

            throw;
        }

        await health.ReportAsync(model.Ref.ProviderId, ProviderStatus.Working, cancellationToken);
        await usage.RecordAsync(new LlmCallRecord(run, model, transcript.Usage, byFallback, clock.GetUtcNow()), cancellationToken);
        return new RoutedTranscript(transcript, model, byFallback);
    }

    private static ProviderStatus? StatusOf(LlmFailureKind kind) => kind switch
    {
        LlmFailureKind.Unreachable => ProviderStatus.Unreachable,
        LlmFailureKind.Unauthorized => ProviderStatus.KeyRefused,
        LlmFailureKind.NoCredit => ProviderStatus.NoCredit,
        _ => null,
    };
}
