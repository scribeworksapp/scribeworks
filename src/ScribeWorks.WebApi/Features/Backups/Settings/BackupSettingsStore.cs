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

    // Writes the whole row. The config's IncludeFiles is not the audio switch, which is its own argument (K4).
    public async Task SaveAsync(BackupConfig config, bool includeAudio, CancellationToken cancellationToken)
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
        var saved = await db.BackupSettings.SingleOrDefaultAsync(s => s.Id == BackupSettingsRow.ONLY_ID, cancellationToken);
        if (saved == null)
        {
            db.BackupSettings.Add(row);
        }
        else
        {
            db.Entry(saved).CurrentValues.SetValues(row);
        }
        await db.SaveChangesAsync(cancellationToken);
    }
}
