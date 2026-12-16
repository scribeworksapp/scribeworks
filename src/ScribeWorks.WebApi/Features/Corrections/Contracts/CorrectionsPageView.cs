namespace ScribeWorks.WebApi.Features.Corrections.Contracts;

/// <summary>
/// GET /api/admin/corrections and PUT /api/admin/corrections/settings (C2, W13). Only people who have joined now count (D16, D27),
/// and every figure is empty while the server switch is off (D30). OffSinceLabel is set while it is off, and Export is null then (C5).
/// </summary>
public record CorrectionsPageView(
    bool Enabled,
    string? OffSinceLabel,
    int JoinedCount,
    int PeopleCount,
    CorrectionTotalsView Totals,
    IReadOnlyList<CorrectedWordView> Words,
    int WordsTotal,
    IReadOnlyList<CorrectionsByModelView> ByModel,
    IReadOnlyList<CorrectionsByLanguageView> ByLanguage,
    IReadOnlyList<CorrectedRecordingView> Recordings,
    CorrectionsExportView? Export);
