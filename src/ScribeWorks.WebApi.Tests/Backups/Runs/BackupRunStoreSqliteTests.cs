using ScribeWorks.WebApi.Tests.Backups.Support;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Backups.Runs;

[TestFixture]
[SqliteOnly("The same contract runs on Postgres in BackupRunStorePostgresTests.")]
public sealed class BackupRunStoreSqliteTests : BackupRunStoreAppTests
{
    protected override Dictionary<string, string?> DatabaseSettings(BackupsTestHost? first) =>
        first is null ? [] : new() { ["SCRIBEWORKS_DB_PATH"] = first.DbPath };
}
