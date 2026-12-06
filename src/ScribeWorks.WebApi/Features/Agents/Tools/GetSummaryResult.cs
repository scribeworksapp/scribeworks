namespace ScribeWorks.WebApi.Features.Agents.Tools;

// get_summary (C4). State is SCR-3's state name and StateLabel its words. With no current version everything from Template to
// Markdown is null or empty and Note says to use get_transcript (D34). Note is also set while a new version is being made or the last run failed.
public sealed record GetSummaryResult(
    ToolRecording Recording,
    string State,
    string StateLabel,
    string? Template,
    string? MadeLabel,
    string? EditedLabel,
    string? Overview,
    IReadOnlyList<SummarySectionResult> Sections,
    string? Markdown,
    string? Note);
