using ScribeWorks.WebApi.Features.Backups.Data;
using ShipLean.Backups;

namespace ScribeWorks.WebApi.Features.Backups.Settings;

// The settings row with its two secrets opened. A null Passphrase, or a null SecretKey beside a sealed one, can't be opened.
public sealed record SavedBackupSettings(BackupSettingsRow Row, string? Passphrase, string? SecretKey)
{
    public bool Unreadable => Passphrase == null || (Row.SealedSecretKey != null && SecretKey == null);

    // What a run works from, or null when a saved secret can't be opened, so that nothing runs.
    public BackupConfig? ToConfig() => Unreadable
        ? null
        : new BackupConfig(
            Row.Enabled, Destination(), Row.Cron, Row.KeepCount, IncludeFiles: true, Passphrase!, Row.PassphraseGeneration,
            Row.UpdatedAt);

    // Keeps the secrets out of anything that prints this.
    public override string ToString() => nameof(SavedBackupSettings);

    private BackupDestinationConfig Destination() => Row.Provider == BackupDestinationConfig.S3Provider
        ? new BackupDestinationConfig(
            Row.Provider,
            new S3DestinationConfig(
                Row.Region!, Row.EndpointUrl, Row.Bucket!, Row.Prefix ?? "", Row.ForcePathStyle, Row.AccessKeyId, SecretKey))
        : new BackupDestinationConfig(Row.Provider, null, new FolderDestinationConfig(Row.FolderPath!));
}
