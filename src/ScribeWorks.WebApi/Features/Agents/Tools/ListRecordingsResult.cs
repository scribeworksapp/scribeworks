namespace ScribeWorks.WebApi.Features.Agents.Tools;

// Hint is set only when there is nothing to list (S16).
public sealed record ListRecordingsResult(IReadOnlyList<RecordingSummary> Recordings, string? NextCursor, string? Hint);
