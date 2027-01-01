using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Backups.Contracts;

// POST test: the destination's fields as typed, saved or not.
public sealed record BackupTestRequest(
    string? Provider,
    string? Bucket,
    string? Region,
    string? EndpointUrl,
    string? Prefix,
    [property: JsonRequired] bool ForcePathStyle,
    string? AccessKeyId,
    string? SecretKey,
    string? FolderPath)
{
    // Keeps the secret key out of anything that prints the request.
    public override string ToString() => nameof(BackupTestRequest);
}
