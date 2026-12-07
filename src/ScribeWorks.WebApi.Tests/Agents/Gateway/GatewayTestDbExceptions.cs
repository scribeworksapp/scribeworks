using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace ScribeWorks.WebApi.Tests.Agents.Gateway;

public static class GatewayTestDbExceptions
{
    public static DbUpdateException UniqueViolation(string message = "unique violation")
    {
        try
        {
            using var connection = new SqliteConnection("Data Source=:memory:");
            connection.Open();
            using var command = connection.CreateCommand();
            command.CommandText = """
                CREATE TABLE Items (Id INTEGER PRIMARY KEY);
                INSERT INTO Items (Id) VALUES (1);
                INSERT INTO Items (Id) VALUES (1);
                """;
            command.ExecuteNonQuery();
        }
        catch (SqliteException exception)
        {
            return new DbUpdateException(message, exception);
        }

        throw new InvalidOperationException("Expected a SQLite unique violation.");
    }
}