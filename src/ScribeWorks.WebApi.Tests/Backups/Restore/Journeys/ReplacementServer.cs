using System.Diagnostics;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Npgsql;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Backups.Support;
using ScribeWorks.WebApi.Tests.Support;
using ShipLean.Backups;

namespace ScribeWorks.WebApi.Tests.Backups.Restore.Journeys;

// The new server of a restore: an empty place, the downloaded destination, and the steps of the restore guide, with the
// server's own program for the commands. The old server is gone by the time these run.
internal sealed class ReplacementServer : IDisposable
{
    private const string PASSPHRASE_SETTING = "SCRIBEWORKS_BACKUP_PASSPHRASE";

    private readonly string _root = Directory.CreateTempSubdirectory("scribe-works-restore-").FullName;

    private WebApplicationFactory<ApiMarker>? _factory;

    private FakeTimeProvider? _clock;

    private string? _postgres;

    public ReplacementServer()
    {
        DbPath = Path.Combine(Directory.CreateDirectory(Path.Combine(_root, "data")).FullName, "scribe-works.db");
    }

    // Where step 2 of docs/backups.md, whose numbers these comments use, puts the destination.
    public string Download => Path.Combine(_root, "backup");

    // Where step 3 puts the database and folders, unencrypted.
    public string Unpacked => Path.Combine(_root, "restore");

    public string AudioFolder => Path.Combine(_root, "audio");

    public string DbPath { get; }

    public WebApplicationFactory<ApiMarker> Factory => _factory ?? throw new InvalidOperationException("The server has not started.");

    public FakeTimeProvider Clock => _clock ?? throw new InvalidOperationException("The server has not started.");

    // The server's own program, with environment variables as its only settings.
    public static async Task<(int Code, string Text)> RunCommandAsync(string passphrase, string audioFolder, params string[] args)
    {
        var start = new ProcessStartInfo("dotnet", [typeof(ApiMarker).Assembly.Location, .. args]);
        foreach (var name in start.Environment.Keys.Where(name => name.StartsWith("SCRIBEWORKS_", StringComparison.Ordinal)).ToList())
        {
            start.Environment.Remove(name);
        }

        start.Environment[PASSPHRASE_SETTING] = passphrase;
        start.Environment[FileBlobStore.BLOB_PATH_SETTING] = audioFolder;
        return await RunAsync(start);
    }

    // Step 3: decrypt the named database object, and unpack it when it is an archive. Returns the database copy.
    public async Task<string> DecryptDatabaseAsync(string key, string passphrase = BackupsTestHost.PASSPHRASE)
    {
        Directory.CreateDirectory(Unpacked);
        // The name without its last ".slbk" says what the object holds.
        var kind = Path.GetExtension(Path.GetFileNameWithoutExtension(key));
        var name = kind == ".tar" ? "backup.tar" : $"database{kind}";
        var decrypted = Path.Combine(Unpacked, name);
        var (code, text) = await RunCommandAsync(
            passphrase, AudioFolder, "decrypt-backup", "--in", Path.Combine(Download, key), "--out", decrypted);
        code.ShouldBe(0, text);
        if (name != "backup.tar")
        {
            return decrypted;
        }

        var tar = await RunAsync(new ProcessStartInfo("tar", ["-xf", decrypted, "-C", Unpacked]));
        tar.Code.ShouldBe(0, tar.Text);
        return Directory.GetFiles(Unpacked, "database.*").Single();
    }

    // Step 4 on SQLite: the copy and the folder of sign-in keys, each where the server reads it.
    public void PutSqlite(string copy)
    {
        File.Copy(copy, DbPath);
        var keys = Path.Combine(Unpacked, "folders", "keys");
        if (Directory.Exists(keys))
        {
            Journey.CopyFolder(keys, DataProtectionSetup.KeysFolderOf(DbPath));
        }
    }

    // Step 5 on Postgres: pg_restore into a new, empty database. The pg_restore beside the pg_dump the server was told to use.
    public async Task PutPostgresAsync(string dump, string? searchPath = null)
    {
        var empty = new NpgsqlConnectionStringBuilder(TestPostgresDatabases.CreateEmpty());
        var pgDump = Environment.GetEnvironmentVariable("SCRIBEWORKS_BACKUP_PG_DUMP");
        var binary = string.IsNullOrWhiteSpace(pgDump) ? "pg_restore" : Path.Combine(Path.GetDirectoryName(pgDump)!, "pg_restore");
        var start = new ProcessStartInfo(
            binary, ["--no-owner", "--no-privileges", "--exit-on-error", $"--dbname={empty.Database}", dump]);
        start.Environment["PGHOST"] = empty.Host;
        start.Environment["PGPORT"] = empty.Port.ToString(System.Globalization.CultureInfo.InvariantCulture);
        start.Environment["PGUSER"] = empty.Username;
        start.Environment["PGPASSWORD"] = empty.Password;
        var (code, text) = await RunAsync(start);
        code.ShouldBe(0, text);
        if (searchPath != null)
        {
            empty.SearchPath = searchPath;
        }

        _postgres = empty.ConnectionString;
    }

    // Decrypts the database and puts it in place, whichever of the two it is.
    public async Task RestoreDatabaseAsync(string key, string passphrase = BackupsTestHost.PASSPHRASE)
    {
        var copy = await DecryptDatabaseAsync(key, passphrase);
        if (copy.EndsWith(".dump", StringComparison.Ordinal))
        {
            await PutPostgresAsync(copy);
        }
        else
        {
            PutSqlite(copy);
        }
    }

    public async Task<string> SqliteScalarAsync(string sql)
    {
        await using var connection = new SqliteConnection($"Data Source={DbPath};Pooling=False");
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = sql;
        return Convert.ToString(await command.ExecuteScalarAsync(), System.Globalization.CultureInfo.InvariantCulture)!;
    }

    // The switch-off in steps 4 (SQLite) and 5 (Postgres), with the guide's own SQL, before the server starts.
    public async Task SwitchScheduleOffAsync()
    {
        if (_postgres == null)
        {
            var changed = await SqliteScalarAsync("""UPDATE "BackupSettings" SET "Enabled" = 0; SELECT changes()""");
            changed.ShouldBe("1");
            return;
        }

        await using var connection = new NpgsqlConnection(_postgres);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand("""UPDATE "BackupSettings" SET "Enabled" = false""", connection);
        (await command.ExecuteNonQueryAsync()).ShouldBe(1);
    }

    // Step 6, for the copies made one by one.
    public Task<(int Code, string Text)> RestoreAudioAsync(string passphrase = BackupsTestHost.PASSPHRASE, string? into = null) =>
        RunCommandAsync(passphrase, into ?? AudioFolder, "restore-blobs", "--in", Download);

    // Step 7.
    public void Start(
        DateTimeOffset now, Dictionary<string, string?>? extraConfig = null, Action<IServiceCollection>? configureServices = null)
    {
        var config = new Dictionary<string, string?>(extraConfig ?? []);
        Journey.AddAccount(config);
        config.TryAdd(FileBlobStore.BLOB_PATH_SETTING, AudioFolder);
        if (_postgres != null)
        {
            config[DatabaseProviders.ConnectionSetting] = _postgres;
        }

        _clock = new FakeTimeProvider(now);
        _factory = TestAppFactory.Create(
            DbPath, BackupsTestHost.ADMIN_EMAIL, _clock, config, configureServices: configureServices);
        _ = _factory.Services;
    }

    // Returns once no run is Running and the lock is free. The clock stands still: a backup times its lease and its steps
    // on it.
    public async Task WaitUntilIdleAsync()
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        var runs = Factory.Services.GetRequiredService<IBackupRunStore>();
        var backupLock = Factory.Services.GetRequiredService<IBackupLock>();
        while (await backupLock.IsHeldAsync(deadline.Token)
            || (await runs.RecentAsync(100, deadline.Token)).Any(run => run.State == BackupRunState.Running))
        {
            await Task.Delay(TimeSpan.FromMilliseconds(20), deadline.Token);
        }
    }

    public async Task<HttpClient> AdminAsync()
    {
        var header = await new TestUsers(Factory.Services, BackupsTestHost.ADMIN_EMAIL).AdminAsync();
        var client = Factory.CreateClient();
        client.DefaultRequestHeaders.Add(TestAuthHandler.HEADER, header);
        return client;
    }

    public void Dispose()
    {
        _factory?.Dispose();
        TestAppFactory.DeleteDatabase(DbPath);
        Directory.Delete(_root, recursive: true);
    }

    private static async Task<(int Code, string Text)> RunAsync(ProcessStartInfo start)
    {
        start.RedirectStandardInput = true;
        start.RedirectStandardOutput = true;
        start.RedirectStandardError = true;
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        using var process = Process.Start(start)!;
        process.StandardInput.Close();
        var output = process.StandardOutput.ReadToEndAsync(deadline.Token);
        var error = process.StandardError.ReadToEndAsync(deadline.Token);
        try
        {
            await process.WaitForExitAsync(deadline.Token);
            return (process.ExitCode, await output + await error);
        }
        finally
        {
            if (!process.HasExited)
            {
                process.Kill(entireProcessTree: true);
            }
        }
    }
}
