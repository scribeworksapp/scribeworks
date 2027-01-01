using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ShipLean.Backups;

namespace ScribeWorks.WebApi.Features.Backups.Restore;

// Where the restore command puts audio back: the audio folder that configuration names. A folder keeps no content type;
// the restored database has it.
public sealed class RecordingAudioTarget : IBackupFileTarget
{
    private readonly FileBlobStore _blobs;

    public RecordingAudioTarget(IConfiguration configuration)
    {
        if (!string.IsNullOrWhiteSpace(configuration[BlobStoreSetup.S3_CONNECTION_SETTING]))
        {
            throw new InvalidOperationException(
                $"This server's audio is in S3 ({BlobStoreSetup.S3_CONNECTION_SETTING} is set), which backups don't include.");
        }

        _blobs = new FileBlobStore(configuration);
    }

    public async Task<bool> ExistsAsync(string key, CancellationToken cancellationToken)
    {
        await using var content = await _blobs.OpenReadAsync(Checked(key), cancellationToken);
        return content != null;
    }

    public Task PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken) =>
        _blobs.SaveAsync(Checked(key), content, cancellationToken);

    // A key comes out of a backup. One with "..", or a rooted one, would land outside the audio folder.
    private static string Checked(string key) =>
        BackupFileKey.IsValid(key) && !Path.IsPathRooted(key)
            ? key
            : throw new ArgumentException($"'{key}' is not a key inside the audio folder.", nameof(key));
}
