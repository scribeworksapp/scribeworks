using ShipLean.Backups;

namespace ScribeWorks.WebApi.Tests.Backups.Restore.Journeys;

// The real config reader, counting its reads. Each look the schedule takes reads the config once, so a count that has gone
// up shows that a server's schedule looked.
internal sealed class CountingConfigReader(IBackupConfigReader inner) : IBackupConfigReader
{
    private int _reads;

    public int Reads => Volatile.Read(ref _reads);

    public async Task<BackupConfig?> ReadAsync(CancellationToken cancellationToken)
    {
        var config = await inner.ReadAsync(cancellationToken);
        Interlocked.Increment(ref _reads);
        return config;
    }
}
