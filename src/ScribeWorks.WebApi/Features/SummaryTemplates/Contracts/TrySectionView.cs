namespace ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;

// One section of a Try it result.
public sealed record TrySectionView(string Heading, IReadOnlyList<TryItemView> Items);
