using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Data.Postgres;

[RequiresTestPostgres]
[TestFixture]
public sealed class TestDatabasesCleanupTests
{
    [Test]
    public void TestDatabases_WhenCleanedUp_ShouldDropOnlyTheDatabasesTheyOwn()
    {
        var owned = new HashSet<string>(StringComparer.Ordinal);
        var createdDatabaseNames = new List<string>();
        string? foreignName = null;
        try
        {
            var firstName = new Npgsql.NpgsqlConnectionStringBuilder(TestPostgresDatabases.CreateEmpty(owned)).Database!;
            createdDatabaseNames.Add(firstName);
            var secondName = new Npgsql.NpgsqlConnectionStringBuilder(TestPostgresDatabases.CreateEmpty(owned)).Database!;
            createdDatabaseNames.Add(secondName);
            foreignName = $"sw_test_{Guid.NewGuid():N}";

            using (var admin = new Npgsql.NpgsqlConnection(TestPostgresServer.AdminConnectionString))
            {
                admin.Open();
                using var create = new Npgsql.NpgsqlCommand($"CREATE DATABASE \"{foreignName}\"", admin);
                create.ExecuteNonQuery();
            }
            createdDatabaseNames.Add(foreignName);

            TestPostgresDatabases.DropOwnedDatabases(owned);

            TestPostgresDatabases.DatabaseExists(firstName).ShouldBeFalse();
            TestPostgresDatabases.DatabaseExists(secondName).ShouldBeFalse();
            TestPostgresDatabases.DatabaseExists(foreignName).ShouldBeTrue();
        }
        finally
        {
            DropAllCreatedDatabases(createdDatabaseNames);
        }
    }

    private static void DropAllCreatedDatabases(IEnumerable<string> databaseNames)
    {
        var failures = new List<Exception>();
        foreach (var name in databaseNames.Distinct(StringComparer.Ordinal))
        {
            try
            {
                DropDatabase(name);
            }
            catch (Exception ex)
            {
                failures.Add(ex);
            }
        }

        if (failures.Count > 0)
        {
            throw new AggregateException(failures);
        }
    }

    private static void DropDatabase(string name)
    {
        var connectionString = new Npgsql.NpgsqlConnectionStringBuilder(TestPostgresServer.AdminConnectionString)
        {
            Database = name,
        }.ConnectionString;
        TestPostgresConnectionMonitoring.ClearConnectionPool(connectionString);
        using var admin = new Npgsql.NpgsqlConnection(TestPostgresServer.AdminConnectionString);
        admin.Open();
        using var drop = new Npgsql.NpgsqlCommand($"DROP DATABASE IF EXISTS \"{name}\" WITH (FORCE)", admin);
        drop.ExecuteNonQuery();
    }
}