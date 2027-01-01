using ScribeWorks.WebApi.Data;
using ShipLean.Backups;

namespace ScribeWorks.WebApi.Features.Backups.Copying;

// The one IBackupDatabase, for SQLite and Postgres alike.
// TODO: CopyAsync is a placeholder. Replace it with the copy of the database in use, without the voice tables' rows.
public sealed class AppBackupDatabase(IConfiguration configuration) : IBackupDatabase
{
    public string Extension => DatabaseProviders.UsesPostgres(configuration) ? "dump" : "sqlite";

    public Task CopyAsync(Stream output, CancellationToken cancellationToken) =>
        throw new NotSupportedException("The database copy isn't built yet.");
}
