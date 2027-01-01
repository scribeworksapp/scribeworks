using ScribeWorks.WebApi.Features.Backups.Contracts;

namespace ScribeWorks.WebApi.Features.Backups.Admin;

// The destination's fields as typed, from a save or a connection test.
public sealed record BackupDestinationInput(
    string? Provider,
    string? Bucket,
    string? Region,
    string? EndpointUrl,
    string? Prefix,
    bool ForcePathStyle,
    string? AccessKeyId,
    string? SecretKey,
    string? FolderPath)
{
    public static BackupDestinationInput From(BackupSettingsRequest request) => new(
        request.Provider, request.Bucket, request.Region, request.EndpointUrl, request.Prefix, request.ForcePathStyle,
        request.AccessKeyId, request.SecretKey, request.FolderPath);

    public static BackupDestinationInput From(BackupTestRequest request) => new(
        request.Provider, request.Bucket, request.Region, request.EndpointUrl, request.Prefix, request.ForcePathStyle,
        request.AccessKeyId, request.SecretKey, request.FolderPath);

    // Keeps the secret key out of anything that prints this.
    public override string ToString() => nameof(BackupDestinationInput);
}
