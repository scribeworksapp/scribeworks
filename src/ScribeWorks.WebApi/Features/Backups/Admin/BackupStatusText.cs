using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Backups.Contracts;
using ScribeWorks.WebApi.Features.Backups.Data;
using ScribeWorks.WebApi.Features.Backups.Settings;
using ShipLean.Backups;
using ShipLean.Backups.Rules;

namespace ScribeWorks.WebApi.Features.Backups.Admin;

// The page's health line: the package's rule, in this app's words.
[RegisterPerRequest]
public sealed class BackupStatusText(IBackupCron cron, TimeProvider clock, BackupAudioLocation audio)
{
    public const string SAME_BUCKET = "Backups go to the same bucket as your audio. Losing that bucket loses both.";

    // recent: newest first, as the run store gives them.
    public BackupStatusView Of(SavedBackupSettings? saved, IReadOnlyList<BackupRun> recent, bool lockHeld, BackupRun? lastSuccess)
    {
        var notice = saved != null && audio.SharesBucket(saved.Row.Bucket, saved.Row.EndpointUrl) ? SAME_BUCKET : null;
        if (saved?.Unreadable == true)
        {
            return new BackupStatusView(
                "unreadable",
                "Save the settings again",
                "The saved passphrase or secret key can't be opened, because this server's sign-in keys have changed. "
                + "Enter them again and save. Nothing is backed up until you do.",
                false,
                notice);
        }

        var row = saved?.Row;
        var now = clock.GetUtcNow();
        var health = BackupHealthRule.Compute(
            row == null ? null : new BackupScheduleState(row.Enabled, row.Cron, row.UpdatedAt), recent, lockHeld, lastSuccess, cron, now);
        var lastGood = lastSuccess == null ? null : BackupLabels.At(lastSuccess.StartedAt);
        return health switch
        {
            BackupHealth.NotConfigured => new BackupStatusView(
                "notSetUp", "Not set up",
                "This server has no backup. If it is lost, every transcript and recording on it is lost too.", false, notice),
            BackupHealth.Running => new BackupStatusView("running", "Backing up now", Started(recent[0]), false, notice),
            BackupHealth.Failing => new BackupStatusView(
                "failing", "Last backup failed", Failed(recent, lockHeld, lastGood), true, notice),
            BackupHealth.Overdue => new BackupStatusView(
                "overdue", "Overdue",
                lastGood == null
                    ? "A scheduled backup didn't run, and there is no good backup yet."
                    : $"A scheduled backup didn't run. Last good backup {lastGood}.",
                true, notice),
            BackupHealth.NeverRun => new BackupStatusView(
                "neverRun", "No backups yet",
                Next(row!, now) is { } first
                    ? $"The first backup runs {first}."
                    : "The schedule is off. Press Back up now to make the first one.",
                true, notice),
            _ => new BackupStatusView(
                "ok", "Healthy",
                Next(row!, now) is { } next
                    ? $"Last backup {lastGood}. Next one {next}."
                    : $"Last backup {lastGood}. The schedule is off.",
                true, notice),
        };
    }

    private static string Started(BackupRun run) => run.Trigger == BackupTriggerKind.Scheduled
        ? $"Started {BackupLabels.At(run.StartedAt)} on schedule."
        : $"Started {BackupLabels.At(run.StartedAt)} by {BackupHistory.By(run)}.";

    // The newest run that has ended: a Running row whose lock is free has ended too.
    private static string Failed(IReadOnlyList<BackupRun> recent, bool lockHeld, string? lastGood)
    {
        var failed = recent.First(r => r.State != BackupRunState.Running || !lockHeld);
        var error = failed.State == BackupRunState.Running ? BackupLabels.STOPPED_RUN : failed.Error;
        var good = lastGood == null ? "No good backup yet." : $"Last good backup {lastGood}.";
        return $"{BackupLabels.At(failed.StartedAt)}: {error} {good}";
    }

    private string? Next(BackupSettingsRow row, DateTimeOffset now) =>
        row.Enabled && cron.Next(row.Cron, now) is { } next ? BackupLabels.At(next) : null;
}
