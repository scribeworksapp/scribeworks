using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Data;

[TestFixture]
public class DbErrorsTests
{
    [Test]
    public async Task DbErrors_WhenSqliteUniqueViolation_ShouldBeTrue()
    {
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = """
            CREATE TABLE Items (Id INTEGER PRIMARY KEY, Code TEXT NOT NULL UNIQUE);
            INSERT INTO Items (Id, Code) VALUES (1, 'a');
            """;
        await command.ExecuteNonQueryAsync();

        await using var duplicate = connection.CreateCommand();
        duplicate.CommandText = "INSERT INTO Items (Id, Code) VALUES (2, 'a')";
        var update = await Should.ThrowAsync<DbUpdateException>(async () =>
        {
            try
            {
                await duplicate.ExecuteNonQueryAsync();
            }
            catch (SqliteException ex)
            {
                throw new DbUpdateException("save failed", ex);
            }
        });

        update.IsUniqueViolation().ShouldBeTrue();
    }

    [Test]
    public async Task DbErrors_WhenSqlitePrimaryKeyViolation_ShouldBeTrue()
    {
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = """
            CREATE TABLE Items (Id INTEGER PRIMARY KEY, Code TEXT NOT NULL);
            INSERT INTO Items (Id, Code) VALUES (1, 'a');
            """;
        await command.ExecuteNonQueryAsync();

        await using var duplicate = connection.CreateCommand();
        duplicate.CommandText = "INSERT INTO Items (Id, Code) VALUES (1, 'b')";
        var update = await Should.ThrowAsync<DbUpdateException>(async () =>
        {
            try
            {
                await duplicate.ExecuteNonQueryAsync();
            }
            catch (SqliteException ex)
            {
                throw new DbUpdateException("save failed", ex);
            }
        });

        update.IsUniqueViolation().ShouldBeTrue();
    }

    [Test]
    [RequiresTestPostgres]
    public async Task DbErrors_WhenPostgresUniqueViolation_ShouldBeTrue()
    {
        var database = $"sw_test_{Guid.NewGuid():N}";
        var admin = new NpgsqlConnectionStringBuilder(RequiresTestPostgresAttribute.ConnectionString!);
        var serverConnectionString = new NpgsqlConnectionStringBuilder(admin.ConnectionString) { Database = "postgres" }.ConnectionString;

        await using (var server = new NpgsqlConnection(serverConnectionString))
        {
            await server.OpenAsync();
            await using var create = server.CreateCommand();
            create.CommandText = $"CREATE DATABASE \"{database}\"";
            await create.ExecuteNonQueryAsync();
        }

        try
        {
            var testConnectionString = new NpgsqlConnectionStringBuilder(admin.ConnectionString) { Database = database }.ConnectionString;
            await using var connection = new NpgsqlConnection(testConnectionString);
            await connection.OpenAsync();
            await using (var setup = connection.CreateCommand())
            {
                setup.CommandText = """
                    CREATE TABLE items (id integer PRIMARY KEY, code text NOT NULL UNIQUE);
                    INSERT INTO items (id, code) VALUES (1, 'a');
                    """;
                await setup.ExecuteNonQueryAsync();
            }

            await using var duplicate = connection.CreateCommand();
            duplicate.CommandText = "INSERT INTO items (id, code) VALUES (2, 'a')";
            var update = await Should.ThrowAsync<DbUpdateException>(async () =>
            {
                try
                {
                    await duplicate.ExecuteNonQueryAsync();
                }
                catch (PostgresException ex)
                {
                    throw new DbUpdateException("save failed", ex);
                }
            });

            update.IsUniqueViolation().ShouldBeTrue();
        }
        finally
        {
            await using var server = new NpgsqlConnection(serverConnectionString);
            await server.OpenAsync();
            await using (var terminate = server.CreateCommand())
            {
                terminate.CommandText = $"""
                    SELECT pg_terminate_backend(pid)
                    FROM pg_stat_activity
                    WHERE datname = '{database}' AND pid <> pg_backend_pid();
                    """;
                await terminate.ExecuteNonQueryAsync();
            }

            await using var drop = server.CreateCommand();
            drop.CommandText = $"DROP DATABASE IF EXISTS \"{database}\"";
            await drop.ExecuteNonQueryAsync();
        }
    }

    [Test]
    public void DbErrors_WhenOtherError_ShouldBeFalse()
    {
        var other = new DbUpdateException("save failed", new InvalidOperationException("not a constraint"));
        other.IsUniqueViolation().ShouldBeFalse();
    }

    [Test]
    [RequiresTestPostgres]
    public async Task DbErrors_WhenPostgresNotNullViolation_ShouldBeFalse()
    {
        var database = $"sw_test_{Guid.NewGuid():N}";
        var admin = new NpgsqlConnectionStringBuilder(RequiresTestPostgresAttribute.ConnectionString!);
        var serverConnectionString = new NpgsqlConnectionStringBuilder(admin.ConnectionString) { Database = "postgres" }.ConnectionString;

        await using (var server = new NpgsqlConnection(serverConnectionString))
        {
            await server.OpenAsync();
            await using var create = server.CreateCommand();
            create.CommandText = $"CREATE DATABASE \"{database}\"";
            await create.ExecuteNonQueryAsync();
        }

        try
        {
            var testConnectionString = new NpgsqlConnectionStringBuilder(admin.ConnectionString) { Database = database }.ConnectionString;
            await using var connection = new NpgsqlConnection(testConnectionString);
            await connection.OpenAsync();
            await using (var setup = connection.CreateCommand())
            {
                setup.CommandText = "CREATE TABLE items (id integer PRIMARY KEY, code text NOT NULL)";
                await setup.ExecuteNonQueryAsync();
            }

            await using var insert = connection.CreateCommand();
            insert.CommandText = "INSERT INTO items (id, code) VALUES (1, NULL)";
            var update = await Should.ThrowAsync<DbUpdateException>(async () =>
            {
                try
                {
                    await insert.ExecuteNonQueryAsync();
                }
                catch (PostgresException ex)
                {
                    throw new DbUpdateException("save failed", ex);
                }
            });

            update.IsUniqueViolation().ShouldBeFalse();
        }
        finally
        {
            await using var server = new NpgsqlConnection(serverConnectionString);
            await server.OpenAsync();
            await using (var terminate = server.CreateCommand())
            {
                terminate.CommandText = $"""
                    SELECT pg_terminate_backend(pid)
                    FROM pg_stat_activity
                    WHERE datname = '{database}' AND pid <> pg_backend_pid();
                    """;
                await terminate.ExecuteNonQueryAsync();
            }

            await using var drop = server.CreateCommand();
            drop.CommandText = $"DROP DATABASE IF EXISTS \"{database}\"";
            await drop.ExecuteNonQueryAsync();
        }
    }
}