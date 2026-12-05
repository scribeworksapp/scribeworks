namespace ScribeWorks.WebApi.Features.Summaries.Contracts;

/// <summary>GET /api/recordings/{id}/summary/versions (C2), newest first.</summary>
public record SummaryVersionsView(IReadOnlyList<SummaryVersionRow> Versions);
