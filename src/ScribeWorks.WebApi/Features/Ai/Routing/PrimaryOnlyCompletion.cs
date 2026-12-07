using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Ai.Usage;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Ai.Routing;

#pragma warning disable S1135
// TODO: replaced by a completion that falls back on a provider-level failure, waits when nothing can answer, and reports each
// provider's health.
#pragma warning restore S1135
// Calls the primary model once and records the call. A failed call records nothing: there is no usage to log.
[RegisterSingleton(For = typeof(IRoutedCompletion))]
public sealed class PrimaryOnlyCompletion(ILlmClient client, ILlmUsageLog usage, TimeProvider clock) : IRoutedCompletion
{
    public async Task<RoutedReply> CompleteAsync(TaskRoute route, LlmRun run, IReadOnlyList<LlmMessage> messages, CancellationToken cancellationToken)
    {
        var reply = await client.CompleteAsync(route.Primary.Endpoint, messages, cancellationToken);
        await usage.RecordAsync(new LlmCallRecord(run, route.Primary, reply.Usage, false, clock.GetUtcNow()), cancellationToken);
        return new RoutedReply(reply.Text, route.Primary, false, reply.Usage);
    }
}
