namespace ScribeWorks.WebApi.Features.Corrections.Contracts;

/// <summary>The headline counts of the Corrections page, with their labels ("67% of 318 corrections") formatted on the server.</summary>
public record CorrectionTotalsView(
    int Total,
    int Misheard,
    int Cleanup,
    int Formatting,
    int Rewrite,
    string MisheardLabel,
    string CleanupLabel,
    string FormattingLabel,
    string RewriteLabel);
