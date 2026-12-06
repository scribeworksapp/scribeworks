namespace ScribeWorks.WebApi.Features.Agents.Tools;

// A "## Heading" section of a summary, with its items in the order written.
public sealed record SummarySectionResult(string Heading, IReadOnlyList<SummaryItemResult> Items);
