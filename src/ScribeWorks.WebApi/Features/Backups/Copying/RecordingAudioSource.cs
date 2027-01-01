using ShipLean.Backups;

namespace ScribeWorks.WebApi.Features.Backups.Copying;

// The audio a run copies, when it is kept in a folder.
// TODO: a placeholder that lists nothing. Replace the three methods with reads of the recordings and the blob store.
public sealed class RecordingAudioSource : IBackupFileSource
{
    public BackupFileRules Rules { get; } = new(
        FileCopyMode.OneObjectPerFile,
        versioned: true,
        NewPassphraseRule.KeepOldCopies,
        unreadable: UnreadableFileRule.CountAndContinue);

    public IAsyncEnumerable<BackupFile> ListAsync(CancellationToken cancellationToken) => AsyncEnumerable.Empty<BackupFile>();

    public IAsyncEnumerable<string> ListDeletedAsync(CancellationToken cancellationToken) => AsyncEnumerable.Empty<string>();

    public Task<BackupFileContent?> OpenAsync(string key, CancellationToken cancellationToken) =>
        Task.FromResult<BackupFileContent?>(null);
}
