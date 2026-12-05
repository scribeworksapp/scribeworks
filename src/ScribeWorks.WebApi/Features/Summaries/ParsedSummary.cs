using ScribeWorks.WebApi.Features.Summaries.Contracts;

namespace ScribeWorks.WebApi.Features.Summaries;

/// <summary>What the card shows of a stored summary: the overview paragraph, then the other sections in order.</summary>
public record ParsedSummary(string? Overview, IReadOnlyList<SummarySectionView> Sections);
