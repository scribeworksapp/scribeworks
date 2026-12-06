namespace ScribeWorks.WebApi.Features.Summaries.Contracts;

/// <summary>PUT /api/recordings/{id}/summary (C2): a hand edit, saved as a new version. Markdown is in the C3 format.</summary>
public record EditSummaryRequest(string Markdown);
