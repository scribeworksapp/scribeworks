using System.Data.Common;
using System.Text;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Tests.Support;

public static class PostgresAppSchemaText
{
    public static async Task<string> AllBaseTableRowsAsync(AppDbContext db)
    {
        var qualified = await db.Database.SqlQueryRaw<QualifiedTable>(
            """
            SELECT table_schema AS "Schema", table_name AS "Name"
            FROM information_schema.tables
            WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'
            ORDER BY table_schema, table_name
            """).ToListAsync();

        await db.Database.OpenConnectionAsync();
        var connection = db.Database.GetDbConnection();
        var text = new StringBuilder();
        foreach (var table in qualified)
        {
            await using var command = connection.CreateCommand();
            command.CommandText = "SELECT t::text FROM "
                + QuoteIdent(table.Schema) + "." + QuoteIdent(table.Name)
                + " AS t";
            await using var reader = await command.ExecuteReaderAsync();
            while (await reader.ReadAsync())
            {
                if (!reader.IsDBNull(0))
                {
                    text.Append(reader.GetString(0));
                }
            }
        }

        return text.ToString();
    }

    private static string QuoteIdent(string identifier)
        => "\"" + identifier.Replace("\"", "\"\"", StringComparison.Ordinal) + "\"";

    private sealed record QualifiedTable(string Schema, string Name);
}