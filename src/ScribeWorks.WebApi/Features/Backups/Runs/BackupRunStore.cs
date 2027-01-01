using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Backups.Data;
using ShipLean.Backups;

namespace ScribeWorks.WebApi.Features.Backups.Runs;

// The run log over the BackupRuns table, as the package's run-store page describes it. Every write is one conditional
// statement, so instances can't both win and a late write from a stopped process changes nothing. The raw statements run on
// both databases. In them an instant is its UTC ticks, an enum is its name and an id is a Guid that EF writes as it does
// everywhere else.
public sealed class BackupRunStore(IServiceScopeFactory scopes) : IBackupRunStore
{
    public Task<IReadOnlyList<Guid>> RunningAsync(CancellationToken cancellationToken) => UseAsync<IReadOnlyList<Guid>>(
        async db => await db.BackupRuns.Where(r => r.State == BackupRunState.Running).Select(r => r.Id).ToListAsync(cancellationToken));

    public Task<int> CloseAbandonedAsync(IReadOnlyList<Guid> ids, string error, DateTimeOffset now, CancellationToken cancellationToken) =>
        UseAsync(db => db.BackupRuns
            .Where(r => ids.Contains(r.Id) && r.State == BackupRunState.Running)
            .ExecuteUpdateAsync(
                set => set
                    .SetProperty(r => r.State, BackupRunState.Failed)
                    .SetProperty(r => r.Error, error)
                    .SetProperty(r => r.FinishedAt, now),
                cancellationToken));

    public Task<BackupRefusal?> TryAddRunningAsync(BackupRun run, CancellationToken cancellationToken) => UseAsync<BackupRefusal?>(
        async db =>
        {
            if (await AddAsync(db, run, cancellationToken))
            {
                return null;
            }

            // The indexes have refused the row. This only says which one did.
            var taken = run.ScheduledFor is not null
                && await db.BackupRuns.AnyAsync(r => r.ScheduledFor == run.ScheduledFor, cancellationToken);
            return taken ? BackupRefusal.OccurrenceTaken : BackupRefusal.Busy;
        });

    public Task<bool> RecordDatabaseAsync(Guid id, string objectKey, long bytes, CancellationToken cancellationToken) =>
        UseAsync(async db => await Running(db, id).ExecuteUpdateAsync(
            set => set
                .SetProperty(r => r.DatabaseObjectKey, objectKey)
                .SetProperty(r => r.DatabaseBytes, bytes),
            cancellationToken) == 1);

    public Task<bool> SucceedAsync(Guid id, BackupOutcome outcome, DateTimeOffset now, CancellationToken cancellationToken) =>
        UseAsync(async db => await Running(db, id).ExecuteUpdateAsync(
            set => set
                .SetProperty(r => r.State, BackupRunState.Succeeded)
                .SetProperty(r => r.FinishedAt, now)
                .SetProperty(r => r.FilesCopied, outcome.FilesCopied)
                .SetProperty(r => r.FilesBytes, outcome.FilesBytes)
                .SetProperty(r => r.FilesMissing, outcome.FilesMissing),
            cancellationToken) == 1);

    public Task<bool> FailAsync(Guid id, string error, DateTimeOffset now, CancellationToken cancellationToken) =>
        UseAsync(async db => await Running(db, id).ExecuteUpdateAsync(
            set => set
                .SetProperty(r => r.State, BackupRunState.Failed)
                .SetProperty(r => r.Error, error)
                .SetProperty(r => r.FinishedAt, now),
            cancellationToken) == 1);

    // The huge LIMIT is there because SQLite takes no OFFSET without one.
    public Task<IReadOnlyList<BackupRun>> ClaimPruneAsync(
        string destinationId, int keepCount, DateTimeOffset now, CancellationToken cancellationToken) =>
        UseAsync<IReadOnlyList<BackupRun>>(async db =>
        {
            var claimed = await db.BackupRuns.FromSql(
                $"""
                UPDATE "BackupRuns" SET "PrunedAt" = {now.UtcTicks}
                WHERE "PrunedAt" IS NULL
                  AND "Id" IN (
                    SELECT "Id" FROM "BackupRuns"
                    WHERE "DestinationId" = {destinationId} AND "State" IN ('Succeeded', 'Failed')
                      AND "DatabaseObjectKey" IS NOT NULL AND "PrunedAt" IS NULL
                    ORDER BY "StartedAt" DESC, "Id" DESC
                    LIMIT 9223372036854775807 OFFSET {keepCount})
                  AND "Id" IS DISTINCT FROM (
                    SELECT "Id" FROM "BackupRuns"
                    WHERE "DestinationId" = {destinationId} AND "State" = 'Succeeded'
                      AND "DatabaseObjectKey" IS NOT NULL AND "PrunedAt" IS NULL
                    ORDER BY "StartedAt" DESC, "Id" DESC
                    LIMIT 1)
                RETURNING *
                """).AsNoTracking().ToListAsync(cancellationToken);
            return [.. claimed.Select(From)];
        });

    public Task<IReadOnlyList<BackupRun>> RecentAsync(int count, CancellationToken cancellationToken) =>
        UseAsync<IReadOnlyList<BackupRun>>(async db =>
        {
            var rows = await Newest(db.BackupRuns.Where(r => r.State != BackupRunState.Skipped))
                .Take(count)
                .ToListAsync(cancellationToken);
            return [.. rows.Select(From)];
        });

    public Task<BackupRun?> LastSuccessAsync(CancellationToken cancellationToken) => UseAsync(async db =>
    {
        var row = await Newest(db.BackupRuns.Where(r => r.State == BackupRunState.Succeeded)).FirstOrDefaultAsync(cancellationToken);
        return row is null ? null : From(row);
    });

    public Task<DateTimeOffset?> LatestOccurrenceAsync(CancellationToken cancellationToken) => UseAsync(db => db.BackupRuns
        .Where(r => r.ScheduledFor != null)
        .OrderByDescending(r => r.ScheduledFor)
        .Select(r => r.ScheduledFor)
        .FirstOrDefaultAsync(cancellationToken));

    public Task RecordSkippedAsync(BackupRun skipped, CancellationToken cancellationToken) =>
        UseAsync(db => AddAsync(db, skipped, cancellationToken));

    // False when one of the unique indexes refused the row.
    private static async Task<bool> AddAsync(AppDbContext db, BackupRun run, CancellationToken cancellationToken) =>
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO "BackupRuns" (
                "Id", "TriggerKind", "State", "ScheduledFor", "StartedAt", "FinishedAt", "RequestedBy", "PassphraseGeneration",
                "DatabaseObjectKey", "DatabaseBytes", "FilesCopied", "FilesBytes", "FilesMissing", "Error", "PrunedAt", "Host",
                "DestinationId")
            VALUES (
                {run.Id}, {run.Trigger.ToString()}, {run.State.ToString()}, {run.ScheduledFor?.UtcTicks}, {run.StartedAt.UtcTicks},
                {run.FinishedAt?.UtcTicks}, {run.RequestedBy}, {run.PassphraseGeneration}, {run.DatabaseObjectKey},
                {run.DatabaseBytes}, {run.FilesCopied}, {run.FilesBytes}, {run.FilesMissing}, {run.Error}, {run.PrunedAt?.UtcTicks},
                {run.Host}, {run.DestinationId})
            ON CONFLICT DO NOTHING
            """,
            cancellationToken) == 1;

    private static IQueryable<BackupRunRow> Running(AppDbContext db, Guid id) =>
        db.BackupRuns.Where(r => r.Id == id && r.State == BackupRunState.Running);

    private static IQueryable<BackupRunRow> Newest(IQueryable<BackupRunRow> runs) =>
        runs.AsNoTracking().OrderByDescending(r => r.StartedAt).ThenByDescending(r => r.Id);

    private static BackupRun From(BackupRunRow row) => new(
        row.Id, row.TriggerKind, row.State, row.ScheduledFor, row.StartedAt, row.FinishedAt, row.RequestedBy,
        row.PassphraseGeneration, row.DatabaseObjectKey, row.DatabaseBytes, row.FilesCopied, row.FilesBytes, row.FilesMissing,
        row.Error, row.PrunedAt, row.Host, row.DestinationId);

    private async Task<T> UseAsync<T>(Func<AppDbContext, Task<T>> use)
    {
        using var scope = scopes.CreateScope();
        return await use(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }
}
