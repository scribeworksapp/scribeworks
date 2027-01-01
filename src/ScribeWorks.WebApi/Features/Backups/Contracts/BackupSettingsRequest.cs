using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Backups.Contracts;

// PUT settings. A null SecretKey or Passphrase keeps the saved one. Every string may be null here, so that the rules, not
// model binding, refuse a missing one with the { error, field } body.
public sealed record BackupSettingsRequest(
    [property: JsonRequired] bool Enabled,
    string? Provider,
    string? Bucket,
    string? Region,
    string? EndpointUrl,
    string? Prefix,
    [property: JsonRequired] bool ForcePathStyle,
    string? AccessKeyId,
    string? SecretKey,
    string? FolderPath,
    string? Cron,
    int? KeepCount,
    [property: JsonRequired] bool IncludeAudio,
    string? Passphrase)
{
    // Keeps the secrets out of anything that prints the request.
    public override string ToString() => nameof(BackupSettingsRequest);
}
