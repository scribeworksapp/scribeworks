using ScribeWorks.WebApi.Features.Summaries.Contracts;

namespace ScribeWorks.WebApi.Features.Summaries;

/// <summary>Reads summary state as the browser and phone show it.</summary>
public interface ISummaryViews
{
    /// <summary>C1 for one recording, as the caller sees it (CanSetUp depends on who asks).</summary>
    Task<SummaryCardView> CardAsync(Guid recordingId);

    /// <summary>The list pill for each id. Always one entry per id asked for, "none" when the recording has no summary state.</summary>
    Task<IReadOnlyDictionary<Guid, SummaryRowView>> RowSummariesAsync(IReadOnlyCollection<Guid> recordingIds);
}
