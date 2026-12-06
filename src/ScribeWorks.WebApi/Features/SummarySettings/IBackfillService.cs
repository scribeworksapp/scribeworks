using ScribeWorks.WebApi.Features.SummarySettings.Contracts;

namespace ScribeWorks.WebApi.Features.SummarySettings;

// Summarise all existing recordings that have no summary, one at a time in the background.
public interface IBackfillService
{
    Task<BackfillStatusView> StatusAsync();

    // action is start or stop; returns the status after it.
    Task<BackfillStatusView> ApplyAsync(string action);
}
