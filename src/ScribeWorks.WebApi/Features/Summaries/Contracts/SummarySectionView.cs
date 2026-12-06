namespace ScribeWorks.WebApi.Features.Summaries.Contracts;

/// <summary>A "## Heading" section after the overview. A section typed as plain text rather than bullets has one item with no time.</summary>
public record SummarySectionView(string Heading, IReadOnlyList<SummaryItemView> Items);
