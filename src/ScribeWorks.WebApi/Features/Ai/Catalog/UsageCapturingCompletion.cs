using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Ai.Catalog;

// Passes every call to the real completion (so it is routed and logged as usual) and keeps the tokens and reported cost, so a
// Test can show what one run took.
public sealed class UsageCapturingCompletion(IRoutedCompletion inner) : IRoutedCompletion
{
    private int _input;
    private int _output;
    private decimal? _reportedCost;

    public int InputTokens => _input;

    public int OutputTokens => _output;

    public decimal? ReportedCostUsd => _reportedCost;

    public async Task<RoutedReply> CompleteAsync(TaskRoute route, LlmRun run, IReadOnlyList<LlmMessage> messages, CancellationToken cancellationToken)
    {
        var reply = await inner.CompleteAsync(route, run, messages, cancellationToken);
        Interlocked.Add(ref _input, reply.Usage.InputTokens);
        Interlocked.Add(ref _output, reply.Usage.OutputTokens);
        if (reply.Usage.ReportedCostUsd is { } cost)
        {
            _reportedCost = (_reportedCost ?? 0m) + cost;
        }
        return reply;
    }
}
