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
            ORDER BY table_name
            """).ToListAsync();

        var text = new StringBuilder();
        foreach (var table in qualified)
        {
            if (!IsSafeIdentifier(table.Schema) || !IsSafeIdentifier(table.Name))
            {
                throw new InvalidOperationException($"Unexpected table name from information_schema: {table.Schema}.{table.Name}");
            }

            var sql = "SELECT t::text AS \"Value\" FROM "
                + Quote(table.Schema) + "." + Quote(table.Name) + " AS t";
            var rows = await db.Database.SqlQueryRaw<string>(sql).ToListAsync();
            foreach (var row in rows)
            {
                text.Append(row);
            }
        }

        return text.ToString();
    }

    private static string Quote(string identifier)
        => "\"" + identifier.Replace("\"", "\"\"", StringComparison.Ordinal) + "\"";

    private static bool IsSafeIdentifier(string name)
    {
        if (name.Length is 0 or > 63)
        {
            return false;
        }

        for (var i = 0; i < name.Length; i++)
        {
            var c = name[i];
            var ok = i == 0
                ? c is >= 'a' and <= 'z' or >= 'A' and <= 'Z' or '_'
                : c is >= 'a' and <= 'z' or >= 'A' and <= 'Z' or >= '0' and <= '9' or '_';
            if (!ok)
            {
                return false;
            }
        }

        return true;
    }

    private sealed record QualifiedTable(string Schema, string Name);
}