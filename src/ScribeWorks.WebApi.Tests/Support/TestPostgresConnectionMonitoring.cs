using Npgsql;

namespace ScribeWorks.WebApi.Tests.Support;

public static class TestPostgresConnectionMonitoring
{
    public static void ClearConnectionPool(string connectionString)
    {
        using var connection = new NpgsqlConnection(connectionString);
        NpgsqlConnection.ClearPool(connection);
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