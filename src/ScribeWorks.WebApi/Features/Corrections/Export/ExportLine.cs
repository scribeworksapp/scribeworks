namespace ScribeWorks.WebApi.Features.Corrections.Export;

// One corrected line: Text is the raw line as it reads now ("" when removed), HeardText what the speech model wrote.
public record ExportLine(
    string Id,
    int Index,
    long StartMs,
    long EndMs,
    string Text,
    string HeardText,
    string? CleanText,
    string? Language,
    IReadOnlyList<ExportChange> Changes,
    ExportRun Run,
    string? CleanupMode,
    string? CleanupModel);
