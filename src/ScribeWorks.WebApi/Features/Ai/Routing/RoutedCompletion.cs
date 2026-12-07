using System.Collections.Concurrent;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Usage;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Ai.Routing;

// Calls the task's primary model. When the provider itself fails (unreachable, key refused, no credit, model gone) it calls the
// fallback instead, unless that would take a local task to the cloud, and a run that has moved to the fallback stays on it
// (D20). Any other failure is thrown for the caller's retries. Every answered call is recorded, and each call reports its
// provider's health. A failed call records no usage: there is none.
[RegisterSingleton(For = typeof(IRoutedCompletion))]
public sealed class RoutedCompletion(ILlmClient client, ILlmUsageLog usage, IProviderHealth health, TimeProvider clock) : IRoutedCompletion
{
    private static readonly TimeSpan RunMemory = TimeSpan.FromHours(6);

    // Runs that moved to the fallback, and when. Old entries go when a new one is added.
    private readonly ConcurrentDictionary<Guid, DateTimeOffset> _onFallback = new();

    public async Task<RoutedReply> CompleteAsync(TaskRoute route, LlmRun run, IReadOnlyList<LlmMessage> messages, CancellationToken cancellationToken)
    {
        var fallback = FallbackRule.AllowedFallback(route);
        if (fallback != null && _onFallback.ContainsKey(run.RunId))
        {
            return await CallAsync(fallback, true, run, messages, cancellationToken);
        }

        try
        {
            return await CallAsync(route.Primary, false, run, messages, cancellationToken);
        }
        catch (LlmFailureException failure) when (fallback != null && FallbackRule.IsProviderLevel(failure.Failure.Kind))
        {
            Remember(run.RunId);
            return await CallAsync(fallback, true, run, messages, cancellationToken);
        }
    }

    private async Task<RoutedReply> CallAsync(RoutedModel model, bool byFallback, LlmRun run, IReadOnlyList<LlmMessage> messages, CancellationToken cancellationToken)
    {
        LlmReply reply;
        try
        {
            reply = await client.CompleteAsync(model.Endpoint, messages, cancellationToken);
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
        await usage.RecordAsync(new LlmCallRecord(run, model, reply.Usage, byFallback, clock.GetUtcNow()), cancellationToken);
        return new RoutedReply(reply.Text, model, byFallback, reply.Usage);
    }

    private static ProviderStatus? StatusOf(LlmFailureKind kind) => kind switch
    {
        LlmFailureKind.Unreachable => ProviderStatus.Unreachable,
        LlmFailureKind.Unauthorized => ProviderStatus.KeyRefused,
        LlmFailureKind.NoCredit => ProviderStatus.NoCredit,
        _ => null,
    };

    private void Remember(Guid runId)
    {
        var now = clock.GetUtcNow();
        foreach (var old in _onFallback.Where(e => now - e.Value > RunMemory).Select(e => e.Key).ToList())
        {
            _onFallback.TryRemove(old, out _);
        }
        _onFallback[runId] = now;
    }
}
