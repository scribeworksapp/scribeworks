using Npgsql;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Tests.Backups.Support;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Backups.Runs;

// In a schema of its own rather than public, so the store's own SQL has to follow the connection's search path.
[TestFixture]
[RequiresTestPostgres]
public sealed class BackupRunStorePostgresTests : BackupRunStoreAppTests
{
    private const string SCHEMA = "backup_runs";

    private string? _connection;

    protected override Dictionary<string, string?> DatabaseSettings(BackupsTestHost? first) =>
        new() { [DatabaseProviders.ConnectionSetting] = _connection ??= CreateDatabaseWithSchema() };

    private static string CreateDatabaseWithSchema()
    {
        var builder = new NpgsqlConnectionStringBuilder(TestPostgresDatabases.CreateEmpty()) { SearchPath = SCHEMA };
        using var connection = new NpgsqlConnection(builder.ConnectionString);
        connection.Open();
        using var command = new NpgsqlCommand($"CREATE SCHEMA {SCHEMA}", connection);
        command.ExecuteNonQuery();
        return builder.ConnectionString;
    }
}
