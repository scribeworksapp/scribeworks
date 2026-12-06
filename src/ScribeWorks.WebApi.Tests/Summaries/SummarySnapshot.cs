using ScribeWorks.WebApi.Features.Summaries.Data;

namespace ScribeWorks.WebApi.Tests.Summaries;

// A recording's summary state as stored: the row, its versions in number order and its saved part notes in part order.
public sealed record SummarySnapshot(Summary Summary, IReadOnlyList<SummaryVersion> Versions, IReadOnlyList<SummaryPart> Parts)
{
    public SummaryVersion? Current => Versions.SingleOrDefault(v => v.Number == Summary.CurrentVersionNumber);
}
