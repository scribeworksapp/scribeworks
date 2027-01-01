using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Backups.Contracts;
using ScribeWorks.WebApi.Features.Backups.Settings;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ShipLean.Backups;
using ShipLean.Backups.Locking;
using ShipLean.Backups.Rules;

namespace ScribeWorks.WebApi.Features.Backups.Admin;

[RegisterPerRequest(For = typeof(IBackupsAdmin))]
public sealed class BackupsAdmin(
    BackupSettingsStore settings,
    BackupDestinationChecks destinations,
    BackupStatusText status,
    BackupCoverage coverage,
    BackupSchedule schedule,
    BackupAudioLocation audio,
    BackupSettingsRules rules,
    IBackupRunStore runs,
    IBackupLock backupLock,
    IBackupTrigger trigger,
    IBackupDestinationFactory factory,
    ICurrentUser currentUser,
    AppDbContext db,
    TimeProvider clock) : IBackupsAdmin
{
    private const int HISTORY = 30;

    private const int SAVE_ATTEMPTS = 5;

    // What the form holds before anything is saved (D5).
    private static readonly BackupSettingsView SUGGESTED = new(
        true, BackupDestinationConfig.FolderProvider, null, null, null, null, false, null, false, null, "0 2 * * *", 14, true, 0, null);

    public async Task<BackupsPageView> PageAsync(CancellationToken cancellationToken)
    {
        var saved = await settings.ReadAsync(cancellationToken);
        var view = saved == null ? SUGGESTED : View(saved);
        var recent = await runs.RecentAsync(HISTORY, cancellationToken);
        var lockHeld = await backupLock.IsHeldAsync(cancellationToken);
        if (!lockHeld && recent.Any(r => r.State == BackupRunState.Running))
        {
            // A run closes its row before it frees the lock, so one that ended since the first read has ended in this one.
            recent = await runs.RecentAsync(HISTORY, cancellationToken);
        }
        var lastSuccess = await runs.LastSuccessAsync(cancellationToken);
        var (lines, audioView) = await coverage.OfAsync(view.IncludeAudio, cancellationToken);
        var audioInS3 = audio.S3 != null;
        return new BackupsPageView(
            status.Of(saved, recent, lockHeld, lastSuccess),
            lines,
            view,
            audioView,
            schedule.Describe(view.Cron, view.Enabled),
            [.. recent.Select(run => BackupHistory.Row(run, lockHeld, audioInS3))]);
    }

    public async Task<BackupsPageView> SaveAsync(BackupSettingsRequest request, CancellationToken cancellationToken)
    {
        // Every check reads the saved row, so a save that lost to another one is checked again against the new row.
        for (var attempt = 0; attempt < SAVE_ATTEMPTS; attempt++)
        {
            if (await TrySaveAsync(request, cancellationToken))
            {
                return await PageAsync(cancellationToken);
            }
        }
        throw new InvalidOperationException($"The backup settings changed under {SAVE_ATTEMPTS} attempts to save them.");
    }

    public async Task<BackupTestView> TestAsync(BackupTestRequest request, CancellationToken cancellationToken)
    {
        var saved = await settings.ReadAsync(cancellationToken);
        await using var destination = factory.Create(destinations.Check(BackupDestinationInput.From(request), saved));
        var probe = await destination.ProbeAsync(cancellationToken);
        return new BackupTestView(probe.Ok, probe.Message);
    }

    public async Task<BackupsPageView> RunNowAsync(CancellationToken cancellationToken)
    {
        var name = await db.Users.Where(u => u.Id == currentUser.Id).Select(u => u.Name).SingleAsync(cancellationToken);
        var result = await trigger.RequestAsync(BackupTriggerKind.Manual, name, null, cancellationToken);
        return result.Refusal switch
        {
            null => await PageAsync(cancellationToken),
            BackupRefusal.NotConfigured => throw new ConflictException("Set up backups first."),
            BackupRefusal.Stopping => throw new ConflictException("The server is stopping. Try again in a minute."),
            _ => throw new ConflictException("A backup is already running."),
        };
    }

    public Task<BackupScheduleView> PreviewScheduleAsync(string? cron, CancellationToken cancellationToken) =>
        Task.FromResult(schedule.Describe(cron ?? "", enabled: true));

    private async Task<bool> TrySaveAsync(BackupSettingsRequest request, CancellationToken cancellationToken)
    {
        var saved = await settings.ReadAsync(cancellationToken);
        var destination = destinations.Check(BackupDestinationInput.From(request), saved);
        var cron = BackupRuleResults.Accepted(rules.Cron(request.Cron));
        var keepCount = BackupRuleResults.Accepted(BackupSettingsRules.KeepCount(request.KeepCount ?? 0));
        // With no new passphrase and none to keep, the rule for a missing one answers.
        var passphrase = request.Passphrase == null && saved?.Passphrase is { } kept
            ? kept
            : BackupRuleResults.Accepted(BackupSettingsRules.Passphrase(request.Passphrase));
        var generation = (saved?.Row.PassphraseGeneration ?? 0) + (request.Passphrase == null ? 0 : 1);

        return await settings.TrySaveAsync(
            new BackupConfig(
                request.Enabled, destination, cron, keepCount, IncludeFiles: true, passphrase, generation, clock.GetUtcNow()),
            request.IncludeAudio,
            saved,
            cancellationToken);
    }

    private static BackupSettingsView View(SavedBackupSettings saved)
    {
        var row = saved.Row;
        return new BackupSettingsView(
            row.Enabled, row.Provider, row.Bucket, row.Region, row.EndpointUrl, row.Prefix, row.ForcePathStyle, row.AccessKeyId,
            saved.SecretKey != null, row.FolderPath, row.Cron, row.KeepCount, row.IncludeAudio, row.PassphraseGeneration,
            $"Saved {BackupLabels.At(row.UpdatedAt)}");
    }
}
