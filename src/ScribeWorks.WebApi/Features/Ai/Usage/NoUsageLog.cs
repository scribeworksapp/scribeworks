using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Ai.Usage;

#pragma warning disable S1135
// TODO: replaced by a log that writes an LlmCall row for every call, with its cost.
#pragma warning restore S1135
[RegisterSingleton(For = typeof(ILlmUsageLog))]
public sealed class NoUsageLog : ILlmUsageLog
{
    public Task RecordAsync(LlmCallRecord call, CancellationToken cancellationToken) => Task.CompletedTask;
}
