namespace ScribeWorks.WebApi.Features.Backups.Contracts;

// Settings › Backups, whole (K7). Every label is written by the server.
public sealed record BackupsPageView(
    BackupStatusView Status,
    IReadOnlyList<BackupCoverageView> Coverage,
    BackupSettingsView Settings,
    BackupAudioView Audio,
    BackupScheduleView Schedule,
    IReadOnlyList<BackupRunView> History);
