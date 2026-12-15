namespace ScribeWorks.WebApi.Features.Corrections.Contracts;

/// <summary>
/// The export field of the Corrections page (C5, W16): how many lines the zip would hold, and the panel's one-line summary.
/// </summary>
public record CorrectionsExportView(int Lines, string SummaryLabel);
