using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Backups.Data;
using ShipLean.Backups;

namespace ScribeWorks.WebApi.Features.Backups.Settings;

// The one BackupSettings row. Nothing is cached: a save, or a switch turned off by hand, applies to the next read.
[RegisterSingleton]
public sealed class BackupSettingsStore(IServiceScopeFactory scopes, BackupSecrets secrets)
{
    public async Task<SavedBackupSettings?> ReadAsync(CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = await db.BackupSettings.AsNoTracking()
            .SingleOrDefaultAsync(s => s.Id == BackupSettingsRow.ONLY_ID, cancellationToken);
        return row == null ? null : new SavedBackupSettings(row, secrets.Open(row.SealedPassphrase), secrets.Open(row.SealedSecretKey));
    }

    // Writes every column in one statement, and only while the row is still the one the caller checked (null: no row yet).
    // False when another save got there first: read again and check again. SealedPassphrase is new on every save, so it tells
    // one save's row from the next. The config's IncludeFiles is not the audio switch, which is its own argument (K4).
    public async Task<bool> TrySaveAsync(
        BackupConfig config, bool includeAudio, SavedBackupSettings? basedOn, CancellationToken cancellationToken)
    {
        var s3 = config.Destination.S3;
        var row = new BackupSettingsRow
        {
            Enabled = config.Enabled,
            Provider = config.Destination.Provider,
            Bucket = s3?.Bucket,
            Region = s3?.Region,
            EndpointUrl = s3?.EndpointUrl,
            Prefix = s3?.Prefix,
            ForcePathStyle = s3?.ForcePathStyle ?? false,
            AccessKeyId = s3?.AccessKeyId,
            SealedSecretKey = string.IsNullOrEmpty(s3?.SecretKey) ? null : secrets.Seal(s3.SecretKey),
            FolderPath = config.Destination.Folder?.Path,
            Cron = config.Cron,
            KeepCount = config.KeepCount,
            IncludeAudio = includeAudio,
            SealedPassphrase = secrets.Seal(config.Passphrase),
            PassphraseGeneration = config.PassphraseGeneration,
            UpdatedAt = config.UpdatedAt,
        };

        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return basedOn == null
            ? await InsertAsync(db, row, cancellationToken)
            : await ReplaceAsync(db, row, basedOn.Row.SealedPassphrase, cancellationToken);
    }

    private static async Task<bool> InsertAsync(AppDbContext db, BackupSettingsRow row, CancellationToken cancellationToken) =>
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO "BackupSettings" (
                "Id", "Enabled", "Provider", "Bucket", "Region", "EndpointUrl", "Prefix", "ForcePathStyle", "AccessKeyId",
                "SealedSecretKey", "FolderPath", "Cron", "KeepCount", "IncludeAudio", "SealedPassphrase", "PassphraseGeneration",
                "UpdatedAt")
            VALUES (
                {row.Id}, {row.Enabled}, {row.Provider}, {row.Bucket}, {row.Region}, {row.EndpointUrl}, {row.Prefix},
                {row.ForcePathStyle}, {row.AccessKeyId}, {row.SealedSecretKey}, {row.FolderPath}, {row.Cron}, {row.KeepCount},
                {row.IncludeAudio}, {row.SealedPassphrase}, {row.PassphraseGeneration}, {row.UpdatedAt.UtcTicks})
            ON CONFLICT DO NOTHING
            """,
            cancellationToken) == 1;

    private static async Task<bool> ReplaceAsync(
        AppDbContext db, BackupSettingsRow row, string checkedPassphrase, CancellationToken cancellationToken) =>
        await db.BackupSettings
            .Where(s => s.Id == BackupSettingsRow.ONLY_ID && s.SealedPassphrase == checkedPassphrase)
            .ExecuteUpdateAsync(
                set => set
                    .SetProperty(s => s.Enabled, row.Enabled)
                    .SetProperty(s => s.Provider, row.Provider)
                    .SetProperty(s => s.Bucket, row.Bucket)
                    .SetProperty(s => s.Region, row.Region)
                    .SetProperty(s => s.EndpointUrl, row.EndpointUrl)
                    .SetProperty(s => s.Prefix, row.Prefix)
                    .SetProperty(s => s.ForcePathStyle, row.ForcePathStyle)
                    .SetProperty(s => s.AccessKeyId, row.AccessKeyId)
                    .SetProperty(s => s.SealedSecretKey, row.SealedSecretKey)
                    .SetProperty(s => s.FolderPath, row.FolderPath)
                    .SetProperty(s => s.Cron, row.Cron)
                    .SetProperty(s => s.KeepCount, row.KeepCount)
                    .SetProperty(s => s.IncludeAudio, row.IncludeAudio)
                    .SetProperty(s => s.SealedPassphrase, row.SealedPassphrase)
                    .SetProperty(s => s.PassphraseGeneration, row.PassphraseGeneration)
                    .SetProperty(s => s.UpdatedAt, row.UpdatedAt),
                cancellationToken) == 1;
}
