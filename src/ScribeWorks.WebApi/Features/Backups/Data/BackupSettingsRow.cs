namespace ScribeWorks.WebApi.Features.Backups.Data;

// The saved backup settings: at most one row, Id = ONLY_ID. The restore guide names this table and Enabled.
public class BackupSettingsRow
{
    public const int ONLY_ID = 1;

    public int Id { get; set; } = ONLY_ID;

    public bool Enabled { get; set; }

    // BackupDestinationConfig.S3Provider or FolderProvider.
    public required string Provider { get; set; }

    public string? Bucket { get; set; }

    public string? Region { get; set; }

    public string? EndpointUrl { get; set; }

    public string? Prefix { get; set; }

    public bool ForcePathStyle { get; set; }

    public string? AccessKeyId { get; set; }

    // Sealed with Data Protection, never the key itself.
    public string? SealedSecretKey { get; set; }

    public string? FolderPath { get; set; }

    public required string Cron { get; set; }

    public int KeepCount { get; set; }

    public bool IncludeAudio { get; set; }

    // Sealed with Data Protection, never the passphrase itself.
    public required string SealedPassphrase { get; set; }

    public int PassphraseGeneration { get; set; }

    // Set by every save, also one that changes nothing else.
    public DateTimeOffset UpdatedAt { get; set; }
}
