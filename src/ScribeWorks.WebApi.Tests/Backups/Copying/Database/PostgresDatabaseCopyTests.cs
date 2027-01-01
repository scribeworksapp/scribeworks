using System.Diagnostics;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Tests.Backups.Support;
using ScribeWorks.WebApi.Tests.Support;
using ShipLean.Backups;

namespace ScribeWorks.WebApi.Tests.Backups.Copying.Database;

// The app lives in a schema of its own, beside another that holds tables with the voice tables' names.
[TestFixture]
[RequiresTestPostgres]
public class PostgresDatabaseCopyTests
{
    private const string SCHEMA = "sw_copy_app";

    private const string OTHER_SCHEMA = "sw_copy_other";

    [Test]
    public async Task CopyAsync_WhenPostgresInAnotherSchema_ShouldHoldPeopleButNoPrints()
    {
        var (connection, host) = await StartAsync();
        using var _ = host;
        await VoiceSeed.AddPersonAsync(host, "one@example.test");
        host.Services.GetRequiredService<IDataProtectionProvider>().CreateProtector("test").Protect("value");
        var signInKeys = await CountAsync(connection, SCHEMA, "DataProtectionKeys");
        signInKeys.ShouldBeGreaterThan(0);
        foreach (var table in (string[])["VoiceProfiles", "VoiceEnrolmentChunks"])
        {
            (await CountAsync(connection, SCHEMA, table)).ShouldBe(1);
            (await CountAsync(connection, OTHER_SCHEMA, table)).ShouldBe(1);
        }

        var run = await host.RunAsync();

        run.State.ShouldBe(BackupRunState.Succeeded, run.Error);
        var restored = await RestoreAsync(host, await host.ReadDatabaseAsync(run.DatabaseObjectKey!));
        (await CountAsync(restored, SCHEMA, "Users")).ShouldBe(await CountAsync(connection, SCHEMA, "Users"));
        (await CountAsync(restored, SCHEMA, "Recordings")).ShouldBe(1);
        (await CountAsync(restored, SCHEMA, "DataProtectionKeys")).ShouldBe(signInKeys);
        (await CountAsync(restored, OTHER_SCHEMA, "Notes")).ShouldBe(1);
        foreach (var schema in (string[])[SCHEMA, OTHER_SCHEMA])
        {
            (await CountAsync(restored, schema, "VoiceProfiles")).ShouldBe(0);
            (await CountAsync(restored, schema, "VoiceEnrolmentChunks")).ShouldBe(0);
        }
    }

    [Test]
    public async Task CopyAsync_WhenTheVoiceTablesAreMissing_ShouldFail()
    {
        var (connection, host) = await StartAsync();
        using var _ = host;
        var database = host.Services.GetRequiredService<IBackupDatabase>();
        using var before = new MemoryStream();
        await database.CopyAsync(before, CancellationToken.None);
        before.Length.ShouldBeGreaterThan(0);
        // The other schema still has tables of these names, which are not the app's.
        await ExecuteAsync(connection, $"""ALTER TABLE "{SCHEMA}"."VoiceProfiles" RENAME TO "Renamed" """);
        using var output = new MemoryStream();

        var failure = await Should.ThrowAsync<DatabaseCopyException>(() => database.CopyAsync(output, CancellationToken.None));

        failure.Message.ShouldContain("VoiceProfiles");
        output.Length.ShouldBe(0);
    }

    private static async Task<(string Connection, BackupsTestHost Host)> StartAsync()
    {
        var empty = TestPostgresDatabases.CreateEmpty();
        await ExecuteAsync(
            empty,
            $"""
            CREATE SCHEMA "{SCHEMA}";
            CREATE SCHEMA "{OTHER_SCHEMA}";
            CREATE TABLE "{OTHER_SCHEMA}"."VoiceProfiles" (payload text);
            CREATE TABLE "{OTHER_SCHEMA}"."VoiceEnrolmentChunks" (payload text);
            CREATE TABLE "{OTHER_SCHEMA}"."Notes" (payload text);
            INSERT INTO "{OTHER_SCHEMA}"."VoiceProfiles" VALUES ('{VoiceSeed.PRINT_MARKER}');
            INSERT INTO "{OTHER_SCHEMA}"."VoiceEnrolmentChunks" VALUES ('{VoiceSeed.PRINT_MARKER}');
            INSERT INTO "{OTHER_SCHEMA}"."Notes" VALUES ('kept');
            """);
        var connection = new NpgsqlConnectionStringBuilder(empty) { SearchPath = SCHEMA }.ConnectionString;
        var host = await BackupsTestHost.StartAsync(
            BackupParts.Database, new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection });
        return (connection, host);
    }

    private static async Task ExecuteAsync(string connectionString, string sql)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync();
    }

    private static async Task<long> CountAsync(string connectionString, string schema, string table)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand($"SELECT count(*) FROM \"{schema}\".\"{table}\"", connection);
        return (long)(await command.ExecuteScalarAsync())!;
    }

    // pg_restore into an empty database, with the pg_restore beside the pg_dump the server was told to use.
    private static async Task<string> RestoreAsync(BackupsTestHost host, byte[] dump)
    {
        var path = Path.Combine(Path.GetDirectoryName(host.DbPath)!, "restore.dump");
        await File.WriteAllBytesAsync(path, dump);
        var restored = TestPostgresDatabases.CreateEmpty();
        var target = new NpgsqlConnectionStringBuilder(restored);
        var pgDump = Environment.GetEnvironmentVariable("SCRIBEWORKS_BACKUP_PG_DUMP");
        var binary = string.IsNullOrWhiteSpace(pgDump) ? "pg_restore" : Path.Combine(Path.GetDirectoryName(pgDump)!, "pg_restore");
        var start = new ProcessStartInfo(binary, ["--exit-on-error", "--no-owner", $"--dbname={target.Database}", path])
        {
            RedirectStandardError = true,
        };
        start.Environment["PGHOST"] = target.Host;
        start.Environment["PGPORT"] = target.Port.ToString(System.Globalization.CultureInfo.InvariantCulture);
        start.Environment["PGUSER"] = target.Username;
        start.Environment["PGPASSWORD"] = target.Password;
        using var process = Process.Start(start)!;
        var errors = await process.StandardError.ReadToEndAsync();
        await process.WaitForExitAsync();
        process.ExitCode.ShouldBe(0, errors);
        return restored;
    }
}
