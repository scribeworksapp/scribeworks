namespace ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;

// The reply to POST /api/summary-templates/try: sections, "Took 6.2 s" and "2 parts" as words.
public sealed record TryTemplateResponse(IReadOnlyList<TrySectionView> Sections, string TookLabel, string PartsLabel);
