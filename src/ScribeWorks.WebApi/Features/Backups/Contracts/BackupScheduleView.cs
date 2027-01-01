namespace ScribeWorks.WebApi.Features.Backups.Contracts;

// A cron expression in words with its next runs: the page's schedule and the preview call.
public sealed record BackupScheduleView(
    bool Valid, string? Error, string? Description, IReadOnlyList<string> NextRuns);
