// A stub carries a plain note saying what replaces it, and an example endpoint URL.
#pragma warning disable S1135, S1075
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.SummarySettings.Contracts;

namespace ScribeWorks.WebApi.Features.SummarySettings.Stubs;

// TODO: replace with the real service, which starts and stops the background run of Summarise all and counts recordings without a summary.
[RegisterSingleton(For = typeof(IBackfillService))]
public sealed class StubBackfillService : IBackfillService
{
    public Task<BackfillStatusView> StatusAsync() => Task.FromResult(new BackfillStatusView(false, 38, 0, "38 recordings have no summary."));

    public Task<BackfillStatusView> ApplyAsync(string action) => Task.FromResult(action == "start"
        ? new BackfillStatusView(true, 38, 0, "Summarising 38 recordings, oldest last.")
        : new BackfillStatusView(false, 38, 0, "38 recordings have no summary."));
}
