using Npgsql;

namespace ScribeWorks.WebApi.Tests.Support;

public static class TestPostgresAdvisoryLockMonitoring
{
    public static async Task WaitForAdvisoryLockWaiterAsync(
        string databaseName,
        CancellationToken cancellationToken = default)
    {
        while (!cancellationToken.IsCancellationRequested)
        {
            if (HasAdvisoryLockWaiter(databaseName))
            {
                return;
            }

            await Task.Yield();
        }

        throw new OperationCanceledException(
            $"Timed out waiting for advisory lock waiter on database {databaseName}.",
            cancellationToken);
    }

    public static bool HasAdvisoryLockWaiter(string databaseName, NpgsqlConnection? observer = null)
    {
        var ownsConnection = observer == null;
        var admin = observer ?? OpenAdmin();
        using var command = new NpgsqlCommand(
            """
            SELECT count(*)::bigint
            FROM pg_locks AS locks
            INNER JOIN pg_stat_activity AS activity ON activity.pid = locks.pid
            WHERE locks.locktype = 'advisory'
              AND NOT locks.granted
              AND activity.datname = @database
              AND activity.wait_event_type = 'Lock'
              AND activity.pid <> pg_backend_pid()
            """,
            admin);
        command.Parameters.AddWithValue("database", databaseName);
        var found = (long)command.ExecuteScalar()! > 0;
        if (ownsConnection)
        {
            admin.Dispose();
        }

        return found;
    }

    private static NpgsqlConnection OpenAdmin()
    {
        var connection = new NpgsqlConnection(TestPostgresServer.AdminConnectionString);
        connection.Open();
        return connection;
    }
}