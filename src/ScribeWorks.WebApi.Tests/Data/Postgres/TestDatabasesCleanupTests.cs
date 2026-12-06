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
        var firstName = new Npgsql.NpgsqlConnectionStringBuilder(TestPostgresDatabases.CreateEmpty(owned)).Database!;
        var secondName = new Npgsql.NpgsqlConnectionStringBuilder(TestPostgresDatabases.CreateEmpty(owned)).Database!;
        var foreignName = $"sw_test_{Guid.NewGuid():N}";

        using (var admin = new Npgsql.NpgsqlConnection(TestPostgresServer.AdminConnectionString))
        {
            admin.Open();
            using var create = new Npgsql.NpgsqlCommand($"CREATE DATABASE \"{foreignName}\"", admin);
            create.ExecuteNonQuery();
        }

        try
        {
            TestPostgresDatabases.DropOwnedDatabases(owned);

            TestPostgresDatabases.DatabaseExists(firstName).ShouldBeFalse();
            TestPostgresDatabases.DatabaseExists(secondName).ShouldBeFalse();
            TestPostgresDatabases.DatabaseExists(foreignName).ShouldBeTrue();
        }
        finally
        {
            using var admin = new Npgsql.NpgsqlConnection(TestPostgresServer.AdminConnectionString);
            admin.Open();
            using var drop = new Npgsql.NpgsqlCommand($"DROP DATABASE IF EXISTS \"{foreignName}\" WITH (FORCE)", admin);
            drop.ExecuteNonQuery();
        }
    }
}