using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Summaries.Contracts;

namespace ScribeWorks.WebApi.Features.Summaries.Stubs;

#pragma warning disable S1135
// TODO: replaced by the real views, which read the summary rows and write the card's labels.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(ISummaryViews))]
public class StubSummaryViews : ISummaryViews
{
    public Task<SummaryCardView> CardAsync(Guid recordingId) => Task.FromResult(NoneCard);

    public Task<IReadOnlyDictionary<Guid, SummaryRowView>> RowSummariesAsync(IReadOnlyCollection<Guid> recordingIds)
        => Task.FromResult<IReadOnlyDictionary<Guid, SummaryRowView>>(recordingIds.ToDictionary(id => id, _ => new SummaryRowView("none", "None")));

    private static SummaryCardView NoneCard { get; } = new(
        SummaryStates.None,
        "No summary yet",
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        false,
        null,
        false,
        null,
        [],
        null,
        null,
        null);
}
