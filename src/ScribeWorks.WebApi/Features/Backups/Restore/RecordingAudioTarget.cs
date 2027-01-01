using ShipLean.Backups;

namespace ScribeWorks.WebApi.Features.Backups.Restore;

// Where the restore command puts audio back.
// TODO: a placeholder. Replace it with writes into the audio folder that configuration names.
public sealed class RecordingAudioTarget : IBackupFileTarget
{
    public Task<bool> ExistsAsync(string key, CancellationToken cancellationToken) =>
        throw new NotSupportedException("Restoring audio isn't built yet.");

    public Task PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken) =>
        throw new NotSupportedException("Restoring audio isn't built yet.");
}
