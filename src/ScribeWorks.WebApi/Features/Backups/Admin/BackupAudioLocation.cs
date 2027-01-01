using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Blobs;

namespace ScribeWorks.WebApi.Features.Backups.Admin;

// Where this server keeps audio, as far as a backup destination has to know.
[RegisterPerRequest]
public sealed class BackupAudioLocation(IConfiguration configuration)
{
    // Null when audio is in a folder.
    public S3BlobConnection? S3 =>
        configuration[BlobStoreSetup.S3_CONNECTION_SETTING] is { } value && !string.IsNullOrWhiteSpace(value)
            ? S3BlobConnection.Parse(value)
            : null;

    public string Folder => configuration[FileBlobStore.BLOB_PATH_SETTING] ?? FileBlobStore.DEFAULT_PATH;

    // The same bucket on the same server. Amazon S3 itself is the one with no address.
    public bool SharesBucket(string? bucket, string? endpointUrl) =>
        S3 is { } audio
        && string.Equals(audio.Bucket, bucket, StringComparison.Ordinal)
        && Address(audio.ServiceUrl?.AbsoluteUri) == Address(endpointUrl);

    private static string? Address(string? url) => url == null ? null : new Uri(url).AbsoluteUri.TrimEnd('/');
}
