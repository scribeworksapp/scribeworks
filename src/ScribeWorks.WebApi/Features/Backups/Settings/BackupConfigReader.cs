using ShipLean.Backups;

namespace ScribeWorks.WebApi.Features.Backups.Settings;

// TODO: a placeholder that answers "nothing saved", so nothing runs. Replace it with a read of the BackupSettings row.
public sealed class BackupConfigReader : IBackupConfigReader
{
    public Task<BackupConfig?> ReadAsync(CancellationToken cancellationToken) => Task.FromResult<BackupConfig?>(null);
}
