namespace ScribeWorks.WebApi.Features.Speakers.Contracts;

/// <summary>
/// The speakers block of a recording view (K2). State is "none", "needs_audio", "queued", "running", "done" or "failed".
/// Rows and Timeline always show what is stored, also while a new run is queued or running. The labels are pre-formatted
/// words and are null when they don't apply.
/// </summary>
public record SpeakersView(
    string State,
    int? ProgressPct,
    string? StatusLabel,
    string? ErrorLabel,
    string? FoundLabel,
    string? EngineLabel,
    string? FixesLabel,
    string? ShortLabel,
    IReadOnlyList<SpeakerRow> Rows,
    IReadOnlyList<TimelineBlock> Timeline);
