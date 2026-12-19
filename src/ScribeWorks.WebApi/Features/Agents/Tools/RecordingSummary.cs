namespace ScribeWorks.WebApi.Features.Agents.Tools;

// One recording in list_recordings (C4). RecordedAt is ISO 8601 with the recording's own offset.
public sealed record RecordingSummary(
    Guid Id,
    string Title,
    DateTimeOffset RecordedAt,
    string RecordedLabel,
    long DurationMs,
    string DurationLabel,
    string Source,
    int Words,
    IReadOnlyList<string> Tags,
    string Url);
