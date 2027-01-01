namespace ScribeWorks.WebApi.Features.Backups.Contracts;

// The saved settings, or the suggestions when nothing is saved. No secret is in it.
public sealed record BackupSettingsView(
    bool Enabled,
    string Provider,
    string? Bucket,
    string? Region,
    string? EndpointUrl,
    string? Prefix,
    bool ForcePathStyle,
    string? AccessKeyId,
    bool HasSecretKey,
    string? FolderPath,
    string Cron,
    int KeepCount,
    bool IncludeAudio,
    int PassphraseGeneration,
    string? SavedLabel);
