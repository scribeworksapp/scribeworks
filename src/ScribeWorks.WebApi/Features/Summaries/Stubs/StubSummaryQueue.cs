using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Summaries.Stubs;

#pragma warning disable S1135
// TODO: replaced by the real queue, which stores the job and wakes the worker.
#pragma warning restore S1135
[RegisterSingleton(For = typeof(ISummaryQueue))]
public class StubSummaryQueue : ISummaryQueue
{
    public Task EnqueueAsync(SummaryJob job) => Task.CompletedTask;

    public Task CancelBackfillAsync() => Task.CompletedTask;
}
