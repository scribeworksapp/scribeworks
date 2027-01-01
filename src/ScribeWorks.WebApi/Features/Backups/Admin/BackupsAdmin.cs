using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Backups.Contracts;

namespace ScribeWorks.WebApi.Features.Backups.Admin;

// TODO: a placeholder that reads and writes nothing and answers every call with the sample values of src/contracts/backups/.
// Replace it with the saved settings, the run log and the package's rules, connection test and trigger.
[RegisterPerRequest(For = typeof(IBackupsAdmin))]
public sealed class BackupsAdmin : IBackupsAdmin
{
    private const string NONE = "—";

    private static readonly BackupScheduleView SCHEDULE = new(
        true, null, "At 02:00", ["2 Jan 2027, 02:00 UTC", "3 Jan 2027, 02:00 UTC", "4 Jan 2027, 02:00 UTC"]);

    private static readonly BackupsPageView PAGE = new(
        new BackupStatusView("ok", "Healthy", "Last backup 1 Jan 2027, 02:00 UTC. Next one 2 Jan 2027, 02:00 UTC.", true, null),
        [
            new("Database", true, "Accounts, transcripts, summaries and settings. Transcripts of deleted recordings are still in the database, so they are in here too."),
            new("Sign-in keys", true, "Kept beside the database file. They also open saved AI keys and webhook secrets."),
            new("Audio", true, "340 recordings, 9.8 GB on this server. When someone deletes a recording, its copy goes at the next backup."),
            new("Voice prints", false, "Left out, with their keys. After a restore, people read the three short passages again."),
        ],
        new BackupSettingsView(
            true, "s3", "acme-backups", "ap-southeast-1", null, "scribeworks/", false, "AKIA4EXAMPLE", true, null,
            "0 2 * * *", 14, true, 2, "Saved 30 Dec 2026, 09:12 UTC"),
        new BackupAudioView(true, "The first backup copies all 9.8 GB and can take hours. Later ones copy only what is new."),
        SCHEDULE,
        [
            Run(1, "1 Jan 2027, 02:00 UTC", "Scheduled", "succeeded", "Succeeded", "1 min 12 s", "48.0 MB", "6 files, 182.0 MB", "2",
                "scribeworks-20270101T020000Z-a41d0e7c-g2.tar.slbk"),
            Run(2, "31 Dec 2026, 02:00 UTC", "Scheduled", "failed", "Failed", "9 s", NONE, NONE, "2",
                "S3 upload on bucket 'acme-backups' failed (AccessDenied, HTTP 403)."),
            Run(3, "30 Dec 2026, 09:14 UTC", "Sam Lee", "succeeded", "Succeeded", "1 min 3 s", "47.0 MB", "11 files, 320.0 MB", "2",
                "1 recording had no audio file on the server. scribeworks-20261230T091402Z-7be3d915-g2.tar.slbk"),
            Run(4, "18 Dec 2026, 02:00 UTC", "Scheduled", "removed", "Removed", "58 s", "46.0 MB", "2 files, 61.0 MB", "1",
                "Removed to make room for newer backups."),
        ]);

    public Task<BackupsPageView> PageAsync(CancellationToken cancellationToken) => Task.FromResult(PAGE);

    public Task<BackupsPageView> SaveAsync(BackupSettingsRequest request, CancellationToken cancellationToken) => Task.FromResult(PAGE);

    public Task<BackupTestView> TestAsync(BackupTestRequest request, CancellationToken cancellationToken) =>
        Task.FromResult(new BackupTestView(true, "Wrote, read and deleted a test object in bucket 'acme-backups'."));

    public Task<BackupsPageView> RunNowAsync(CancellationToken cancellationToken) => Task.FromResult(PAGE with
    {
        Status = new BackupStatusView("running", "Backing up now", "Started 1 Jan 2027, 09:20 UTC by Sam Lee.", false, null),
        History = [Run(5, "1 Jan 2027, 09:20 UTC", "Sam Lee", "running", "Running", NONE, NONE, NONE, "2", null), .. PAGE.History],
    });

    public Task<BackupScheduleView> PreviewScheduleAsync(string? cron, CancellationToken cancellationToken) => Task.FromResult(SCHEDULE);

    private static BackupRunView Run(
        int number, string started, string by, string state, string stateLabel, string took, string database, string audio,
        string passphrase, string? note) =>
        new(new Guid($"00000000-0000-4000-8000-{number:D12}"), started, by, state, stateLabel, took, database, audio, passphrase, note);
}
