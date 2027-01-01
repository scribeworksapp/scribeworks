using ShipLean.Backups;

namespace ScribeWorks.WebApi.Features.Backups.Runs;

// TODO: a placeholder that keeps nothing and refuses every run as Busy. Replace it with the run log over the BackupRuns table.
public sealed class BackupRunStore : IBackupRunStore
{
    public Task<IReadOnlyList<Guid>> RunningAsync(CancellationToken cancellationToken) => Task.FromResult<IReadOnlyList<Guid>>([]);

    public Task<int> CloseAbandonedAsync(IReadOnlyList<Guid> ids, string error, DateTimeOffset now, CancellationToken cancellationToken) =>
        Task.FromResult(0);

    public Task<BackupRefusal?> TryAddRunningAsync(BackupRun run, CancellationToken cancellationToken) =>
        Task.FromResult<BackupRefusal?>(BackupRefusal.Busy);

    public Task<bool> RecordDatabaseAsync(Guid id, string objectKey, long bytes, CancellationToken cancellationToken) =>
        Task.FromResult(false);

    public Task<bool> SucceedAsync(Guid id, BackupOutcome outcome, DateTimeOffset now, CancellationToken cancellationToken) =>
        Task.FromResult(false);

    public Task<bool> FailAsync(Guid id, string error, DateTimeOffset now, CancellationToken cancellationToken) => Task.FromResult(false);

    public Task<IReadOnlyList<BackupRun>> ClaimPruneAsync(
        string destinationId, int keepCount, DateTimeOffset now, CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<BackupRun>>([]);

    public Task<IReadOnlyList<BackupRun>> RecentAsync(int count, CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<BackupRun>>([]);

    public Task<BackupRun?> LastSuccessAsync(CancellationToken cancellationToken) => Task.FromResult<BackupRun?>(null);

    public Task<DateTimeOffset?> LatestOccurrenceAsync(CancellationToken cancellationToken) => Task.FromResult<DateTimeOffset?>(null);

    public Task RecordSkippedAsync(BackupRun skipped, CancellationToken cancellationToken) => Task.CompletedTask;
}
