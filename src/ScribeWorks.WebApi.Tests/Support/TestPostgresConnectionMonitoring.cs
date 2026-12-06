using Npgsql;

namespace ScribeWorks.WebApi.Tests.Support;

public static class TestPostgresConnectionMonitoring
{
    public static void ClearConnectionPool(string connectionString)
    {
        try
        {
            using var connection = new NpgsqlConnection(connectionString);
            connection.Open();
            NpgsqlConnection.ClearPool(connection);
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.InvalidCatalogName)
        {
            // Database was already dropped; nothing to clear from the client pool for that catalog.
        }
    }

    public static IReadOnlyList<int> ListBackendPidsForDatabase(string databaseName, NpgsqlConnection? observer = null)
    {
        var ownsConnection = observer == null;
        var admin = observer ?? OpenAdmin();
        try
        {
            using var command = new NpgsqlCommand(
                """
                SELECT pid
                FROM pg_stat_activity
                WHERE datname = @database
                  AND pid <> pg_backend_pid()
                """,
                admin);
            command.Parameters.AddWithValue("database", databaseName);
            var pids = new List<int>();
            using var reader = command.ExecuteReader();
            while (reader.Read())
            {
                pids.Add(reader.GetInt32(0));
            }

            return pids;
        }
        finally
        {
            if (ownsConnection)
            {
                admin.Dispose();
            }
        }
    }

    public static async Task AssertDatabaseBackendsClosedAsync(
        string databaseName,
        IReadOnlyList<int> backendPidsBeforeDispose,
        TimeSpan timeout,
        string? poolConnectionString = null,
        CancellationToken cancellationToken = default)
    {
        var remainingCaptured = new HashSet<int>(backendPidsBeforeDispose);
        var started = Environment.TickCount64;
        await using var observer = new NpgsqlConnection(TestPostgresServer.AdminConnectionString);
        await observer.OpenAsync(cancellationToken);

        while (true)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (!string.IsNullOrWhiteSpace(poolConnectionString))
            {
                ClearConnectionPool(poolConnectionString);
            }

            PruneCapturedBackendPids(remainingCaptured, databaseName, observer);
            var aliveOnDatabase = ListBackendPidsForDatabase(databaseName, observer);
            if (remainingCaptured.Count == 0 && aliveOnDatabase.Count == 0)
            {
                await Task.Yield();
                if (!string.IsNullOrWhiteSpace(poolConnectionString))
                {
                    ClearConnectionPool(poolConnectionString);
                }

                PruneCapturedBackendPids(remainingCaptured, databaseName, observer);
                var confirm = ListBackendPidsForDatabase(databaseName, observer);
                if (remainingCaptured.Count == 0 && confirm.Count == 0)
                {
                    return;
                }
            }

            if (Environment.TickCount64 - started > timeout.TotalMilliseconds)
            {
                var aliveCaptured = remainingCaptured.OrderBy(static pid => pid).ToArray();
                throw new InvalidOperationException(
                    $"Timed out after {timeout} waiting for PostgreSQL backends on {databaseName} to disappear from pg_stat_activity. "
                    + $"Captured before dispose: [{string.Join(", ", backendPidsBeforeDispose.OrderBy(static pid => pid))}]. "
                    + $"Captured still alive: [{string.Join(", ", aliveCaptured)}]. "
                    + $"Backends on database: [{string.Join(", ", aliveOnDatabase.OrderBy(static pid => pid))}]");
            }

            await Task.Yield();
        }
    }

    private static void PruneCapturedBackendPids(HashSet<int> remainingCaptured, string databaseName, NpgsqlConnection observer)
    {
        if (remainingCaptured.Count == 0)
        {
            return;
        }

        using var command = new NpgsqlCommand(
            """
            SELECT pid
            FROM pg_stat_activity
            WHERE pid = ANY (@pids)
              AND datname = @database
            """,
            observer);
        command.Parameters.AddWithValue("pids", remainingCaptured.ToArray());
        command.Parameters.AddWithValue("database", databaseName);
        var stillOnDatabase = new List<int>();
        using var reader = command.ExecuteReader();
        while (reader.Read())
        {
            stillOnDatabase.Add(reader.GetInt32(0));
        }

        var stillOnDatabaseSet = stillOnDatabase.ToHashSet();
        remainingCaptured.RemoveWhere(pid => !stillOnDatabaseSet.Contains(pid));
    }

    public static int CountConnectionsToDatabases(IEnumerable<string> databaseNames)
    {
        var names = databaseNames as string[] ?? databaseNames.ToArray();
        if (names.Length == 0)
        {
            return 0;
        }

        using var admin = OpenAdmin();
        using var command = new NpgsqlCommand(
            """
            SELECT count(*)::bigint
            FROM pg_stat_activity
            WHERE datname = ANY (@names)
              AND pid <> pg_backend_pid()
            """,
            admin);
        command.Parameters.AddWithValue("names", names);
        return (int)(long)command.ExecuteScalar()!;
    }

    public static int CountAllSwTestConnections()
    {
        using var admin = OpenAdmin();
        using var command = new NpgsqlCommand(
            """
            SELECT count(*)::bigint
            FROM pg_stat_activity
            WHERE datname LIKE 'sw_test_%'
              AND pid <> pg_backend_pid()
            """,
            admin);
        return (int)(long)command.ExecuteScalar()!;
    }

    private static NpgsqlConnection OpenAdmin()
    {
        var connection = new NpgsqlConnection(TestPostgresServer.AdminConnectionString);
        connection.Open();
        return connection;
    }
}