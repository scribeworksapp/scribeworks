using Npgsql;

namespace ScribeWorks.WebApi.Tests.Agents.Search;

internal static class PostgresSearchTsvectorTestSql
{
    private static readonly HashSet<string> BudgetHelpersInstalledFor = new(StringComparer.Ordinal);
    private static readonly HashSet<string> Round6InstalledFor = new(StringComparer.Ordinal);

    public static async Task EnsureBudgetTestHelpersAsync(NpgsqlConnection connection)
    {
        var key = connection.Database;
        lock (BudgetHelpersInstalledFor)
        {
            if (BudgetHelpersInstalledFor.Contains(key))
            {
                return;
            }
        }

        await ExecuteSqlFileAsync(connection, "scribeworks_tsvector_budget_test_helpers.sql");
        lock (BudgetHelpersInstalledFor)
        {
            BudgetHelpersInstalledFor.Add(key);
        }
    }

    public static async Task EnsureRoundSixReferenceAsync(NpgsqlConnection connection)
    {
        var key = connection.Database;
        lock (Round6InstalledFor)
        {
            if (Round6InstalledFor.Contains(key))
            {
                return;
            }
        }

        await EnsureBudgetTestHelpersAsync(connection);
        await ExecuteSqlFileAsync(connection, "scribeworks_segment_search_vector_round6.sql");
        lock (Round6InstalledFor)
        {
            Round6InstalledFor.Add(key);
        }
    }

    private static async Task ExecuteSqlFileAsync(NpgsqlConnection connection, string fileName)
    {
        var sqlPath = Path.Combine(AppContext.BaseDirectory, "Agents", "Search", "Sql", fileName);
        File.Exists(sqlPath).ShouldBeTrue(sqlPath);
        var sql = await File.ReadAllTextAsync(sqlPath);
        await using var command = connection.CreateCommand();
        command.CommandText = sql;
        await command.ExecuteNonQueryAsync();
    }
}