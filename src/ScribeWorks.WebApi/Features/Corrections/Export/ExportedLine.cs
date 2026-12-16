namespace ScribeWorks.WebApi.Features.Corrections.Export;

// A line the rule let in, before it has its export id and its recording's run (those come from the whole selection).
public record ExportedLine(
    int Index,
    long StartMs,
    long EndMs,
    string Text,
    string HeardText,
    string? CleanText,
    string? Language,
    IReadOnlyList<ExportChange> Changes,
    string? CleanupMode,
    string? CleanupModel);
