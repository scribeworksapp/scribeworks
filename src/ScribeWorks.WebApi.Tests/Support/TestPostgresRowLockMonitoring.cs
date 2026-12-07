using Npgsql;

namespace ScribeWorks.WebApi.Tests.Support;

public static class TestPostgresRowLockMonitoring
{
    public static async Task WaitForRowOrTransactionLockWaiterAsync(
        string databaseName,
        TimeSpan? timeout = null,
        CancellationToken cancellationToken = default)
    {
        var started = Environment.TickCount64;
        var limit = timeout ?? TestPostgresHostWait.DefaultJoinTimeout;
        while (true)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (Environment.TickCount64 - started > limit.TotalMilliseconds)
            {
                throw new InvalidOperationException(
                    $"Timed out after {limit} waiting for a row or transaction lock waiter on database {databaseName}.");
            }

            if (HasRowOrTransactionLockWaiter(databaseName))
            {
                return;
            }

            await Task.Yield();
        }
    }

    public static bool HasRowOrTransactionLockWaiter(string databaseName)
    {
        using var admin = OpenAdmin();
        using var command = new NpgsqlCommand(
            """
            SELECT count(*)::bigint
            FROM pg_locks AS locks
            INNER JOIN pg_stat_activity AS activity ON activity.pid = locks.pid
            WHERE NOT locks.granted
              AND activity.datname = @database
              AND activity.wait_event_type = 'Lock'
              AND locks.locktype IN ('transactionid', 'tuple', 'relation')
              AND activity.pid <> pg_backend_pid()
            """,
            admin);
        command.Parameters.AddWithValue("database", databaseName);
        return (long)command.ExecuteScalar()! > 0;
    }

    private static NpgsqlConnection OpenAdmin()
    {
        var connection = new NpgsqlConnection(TestPostgresServer.AdminConnectionString);
        connection.Open();
        return connection;
    }
}