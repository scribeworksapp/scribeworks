using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using Npgsql;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Tests.Support;

public static class TestPostgresDatabases
{
    public const string TestDbSetting = "SCRIBEWORKS_TEST_DB";

    private const string NamePrefix = "sw_test_";

    private static readonly ConcurrentDictionary<string, Lazy<string>> ConnectionsByPath = new();

    private static readonly ConcurrentDictionary<string, SemaphoreSlim> CreationLocks = new(StringComparer.Ordinal);

    private static readonly ConcurrentDictionary<string, byte> Owned = new();

    public static bool IsEnabled => Environment.GetEnvironmentVariable(TestDbSetting) == "postgres";

    public static IReadOnlyCollection<string> OwnedNames => [.. Owned.Keys];

    public static IReadOnlyDictionary<string, string?> SettingsFor(string dbPath, IReadOnlyDictionary<string, string?>? extraConfig)
    {
        if (!IsEnabled)
        {
            return new Dictionary<string, string?>();
        }

        if (TryReadExplicitConnection(extraConfig, out _))
        {
            return new Dictionary<string, string?>();
        }

        if (Environment.GetEnvironmentVariable(DatabaseProviders.ConnectionSetting) is { Length: > 0 })
        {
            return new Dictionary<string, string?>();
        }

        var fullPath = Path.GetFullPath(dbPath);
        var connectionString = ConnectionsByPath
            .GetOrAdd(fullPath, path => new Lazy<string>(() => CreateSharedForPath(path), LazyThreadSafetyMode.ExecutionAndPublication))
            .Value;
        return new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connectionString };
    }

    public static string DatabaseNameFor(string dbPath)
    {
        var normalizedPath = Path.GetFullPath(dbPath);
        var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(normalizedPath))).ToLowerInvariant();
        var maxHashLength = 63 - NamePrefix.Length;
        return NamePrefix + hash[..Math.Min(hash.Length, maxHashLength)];
    }

    public static string CreateEmptyLocaleC(ISet<string>? ownership = null)
    {
        var name = $"{NamePrefix}{Guid.NewGuid():N}";
        using (var admin = OpenAdmin())
        {
            Execute(admin, $"CREATE DATABASE \"{name}\" TEMPLATE template0 ENCODING 'UTF8' LOCALE 'C'");
        }

        if (ownership == null)
        {
            RecordOwned(name);
        }
        else
        {
            ownership.Add(name);
        }

        return ConnectionStringFor(name);
    }

    public static string CreateEmpty(ISet<string>? ownership = null)
    {
        var name = $"{NamePrefix}{Guid.NewGuid():N}";
        CreateDatabase(name);
        if (ownership == null)
        {
            RecordOwned(name);
        }
        else
        {
            ownership.Add(name);
        }

        return ConnectionStringFor(name);
    }

    public static void RecordOwned(string databaseName) => Owned.TryAdd(databaseName, 0);

    public static void DropOwnedDatabases(IEnumerable<string> databaseNames)
    {
        foreach (var name in databaseNames)
        {
            if (!name.StartsWith(NamePrefix, StringComparison.Ordinal))
            {
                throw new InvalidOperationException($"Refusing to drop database {name}: name must start with {NamePrefix}.");
            }

            DropDatabase(name);
        }
    }

    public static void DropAllOwnedThisRun() => DropOwnedDatabases(Owned.Keys.ToArray());

    public static bool DatabaseExists(string databaseName)
    {
        using var admin = OpenAdmin();
        return Scalar(admin, "SELECT count(*)::bigint FROM pg_database WHERE datname = @name", databaseName) != 0;
    }

    private static string CreateSharedForPath(string dbPath)
    {
        var name = DatabaseNameFor(dbPath);
        var gate = CreationLocks.GetOrAdd(name, _ => new SemaphoreSlim(1, 1));
        gate.Wait();
        try
        {
            if (!DatabaseExists(name))
            {
                CreateDatabase(name);
                RecordOwned(name);
            }

            return ConnectionStringFor(name);
        }
        finally
        {
            gate.Release();
        }
    }

    private static void CreateDatabase(string name)
    {
        using var admin = OpenAdmin();
        Execute(admin, $"CREATE DATABASE \"{name}\"");
    }

    private static void DropDatabase(string name)
    {
        var connectionString = ConnectionStringFor(name);
        TestPostgresConnectionMonitoring.ClearConnectionPool(connectionString);

        using var admin = OpenAdmin();
        Execute(admin, $"DROP DATABASE IF EXISTS \"{name}\" WITH (FORCE)");
    }

    private static string ConnectionStringFor(string database)
        => new NpgsqlConnectionStringBuilder(TestPostgresServer.AdminConnectionString) { Database = database, Pooling = true, MaxPoolSize = 10 }.ConnectionString;

    private static NpgsqlConnection OpenAdmin()
    {
        var connection = new NpgsqlConnection(TestPostgresServer.AdminConnectionString);
        connection.Open();
        return connection;
    }

    private static void Execute(NpgsqlConnection connection, string sql)
    {
        using var command = new NpgsqlCommand(sql, connection) { CommandTimeout = 300 };
        command.ExecuteNonQuery();
    }

    private static long Scalar(NpgsqlConnection connection, string sql, string name)
    {
        using var command = new NpgsqlCommand(sql, connection);
        command.Parameters.AddWithValue("name", name);
        return (long)command.ExecuteScalar()!;
    }

    private static bool TryReadExplicitConnection(IReadOnlyDictionary<string, string?>? extraConfig, out string connection)
    {
        connection = string.Empty;
        if (extraConfig == null)
        {
            return false;
        }

        foreach (var (key, value) in extraConfig)
        {
            if (string.Equals(key, DatabaseProviders.ConnectionSetting, StringComparison.OrdinalIgnoreCase)
                && !string.IsNullOrWhiteSpace(value))
            {
                connection = value;
                return true;
            }
        }

        return false;
    }
}