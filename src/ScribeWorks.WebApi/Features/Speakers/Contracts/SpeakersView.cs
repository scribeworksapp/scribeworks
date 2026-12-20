using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Speakers.Contracts;

/// <summary>
/// The speakers block of a recording view (K2). State is "none", "needs_audio", "queued", "running", "done" or "failed".
/// Rows and Timeline always show what is stored, also while a new run is queued or running. Source is "phone" or "server",
/// null when nothing has written speakers. MatchNote is the line under the speakers about where matched names come from. The labels are pre-formatted words and are null when they don't apply.
/// </summary>
public record SpeakersView(
    [param: PhoneValues("none", "needs_audio", "queued", "running", "done", "failed")] string State,
    int? ProgressPct,
    string? StatusLabel,
    string? ErrorLabel,
    string? FoundLabel,
    string? EngineLabel,
    string? FixesLabel,
    string? ShortLabel,
    IReadOnlyList<SpeakerRow> Rows,
    IReadOnlyList<TimelineBlock> Timeline,
    [param: PhoneValues("phone", "server")] string? Source = null,
    string? SourceTag = null,
    string? FooterLabel = null,
    string? PeopleLabel = null,
    int? PeopleCount = null,
    string? MatchNote = null);
