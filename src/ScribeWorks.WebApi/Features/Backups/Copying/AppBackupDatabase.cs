using Microsoft.EntityFrameworkCore;
using Npgsql;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ShipLean.Backups;
using ShipLean.Backups.Database.Postgres;

namespace ScribeWorks.WebApi.Features.Backups.Copying;

// The one IBackupDatabase, for SQLite and Postgres alike. The package does the copying. Which database is in use, and where
// its voice-print tables are, is only known when a copy is asked for. Their rows never go into a copy.
public sealed class AppBackupDatabase(IServiceProvider services, IConfiguration configuration, SignInKeysFolder keys) : IBackupDatabase
{
    // Every table of that name, and whether it is the one the app's own connection means by the name alone.
    private const string TABLES_NAMED =
        "SELECT n.nspname::text, c.relname::text, pg_catalog.pg_table_is_visible(c.oid) "
        + "FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace "
        + "WHERE c.relname = ANY(@names) AND c.relkind IN ('r', 'p') AND c.relpersistence <> 't' ORDER BY 1, 2";

    public string Extension => DatabaseProviders.UsesPostgres(configuration) ? "dump" : "sqlite";

    public async Task CopyAsync(Stream output, CancellationToken cancellationToken)
    {
        if (DatabaseProviders.UsesPostgres(configuration))
        {
            await (await PostgresAsync(cancellationToken)).CopyAsync(output, cancellationToken);
            return;
        }

        keys.Refresh();
        await Sqlite().CopyAsync(output, cancellationToken);
    }

    // The package's SQLite copy is internal, so it is taken from a registration of its own and made with the app's services.
    private IBackupDatabase Sqlite()
    {
        var dbPath = configuration[DataProtectionSetup.DB_PATH_SETTING] ?? DataProtectionSetup.DEFAULT_DB_PATH;
        using var scope = services.CreateScope();
        var builder = new BackupsBuilder(new ServiceCollection(), BackupsSetup.OPTIONS).UseSqlite(
            _ => $"Data Source={dbPath}",
            new SqliteCopyOptions { ExcludeRowsOf = [.. VoiceTables(scope.ServiceProvider.GetRequiredService<AppDbContext>())] });
        var factory = builder.Services.Single(service => service.ServiceType == typeof(IBackupDatabase)).ImplementationFactory!;
        return (IBackupDatabase)factory(services);
    }

    // pg_dump copies every schema, so the voice tables are left out of each one that has them.
    private async Task<IBackupDatabase> PostgresAsync(CancellationToken cancellationToken)
    {
        var excluded = new List<string>();
        var own = new HashSet<string>(StringComparer.Ordinal);
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var names = VoiceTables(db);
        try
        {
            await db.Database.OpenConnectionAsync(cancellationToken);
            await using var command = new NpgsqlCommand(TABLES_NAMED, (NpgsqlConnection)db.Database.GetDbConnection());
            command.Parameters.AddWithValue("names", names.ToArray());
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            while (await reader.ReadAsync(cancellationToken))
            {
                var schema = reader.GetString(0);
                var table = reader.GetString(1);
                if (schema.Contains('.', StringComparison.Ordinal))
                {
                    throw new DatabaseCopyException($"The rows of '{table}' can't be left out: the name of its schema, '{schema}', has a dot.");
                }

                excluded.Add($"{schema}.{table}");
                if (reader.GetBoolean(2))
                {
                    own.Add(table);
                }
            }
        }
        catch (NpgsqlException exception)
        {
            cancellationToken.ThrowIfCancellationRequested();

            // The type and the server's code only: a message of the driver can quote the connection string.
            var code = exception is PostgresException postgres ? $" {postgres.SqlState}" : "";
            throw new DatabaseCopyException($"The database could not be checked for the voice print tables: {exception.GetType().Name}{code}.");
        }

        if (!own.SetEquals(names))
        {
            throw new DatabaseCopyException(
                $"The voice print tables ({string.Join(", ", names.Except(own))}) were not found, so the database was not copied.");
        }

        return new PostgresBackupDatabase(
            BackupsSetup.OPTIONS,
            configuration,
            () => configuration[DatabaseProviders.ConnectionSetting]!,
            new PostgresCopyOptions { ExcludeRowsOf = [.. excluded] });
    }

    private static IReadOnlyList<string> VoiceTables(AppDbContext db) =>
    [
        db.Model.FindEntityType(typeof(VoiceProfile))!.GetTableName()!,
        db.Model.FindEntityType(typeof(VoiceEnrolmentChunk))!.GetTableName()!,
    ];
}
