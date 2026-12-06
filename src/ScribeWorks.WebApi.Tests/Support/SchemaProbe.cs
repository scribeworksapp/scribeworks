using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Tests.Support;

public static class SchemaProbe
{
    public static Task<bool> TableExistsAsync(AppDbContext db, string table)
        => db.Database.IsNpgsql()
            ? ExistsAsync(db, """
                SELECT COUNT(*)::int AS "Value"
                FROM information_schema.tables
                WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' AND table_name = {0}
                """, table)
            : ExistsAsync(db, "SELECT COUNT(*) AS \"Value\" FROM sqlite_master WHERE type = 'table' AND name = {0}", table);

    public static Task<bool> IndexExistsAsync(AppDbContext db, string indexName)
        => db.Database.IsNpgsql()
            ? ExistsAsync(db, """
                SELECT COUNT(*)::int AS "Value"
                FROM pg_indexes
                WHERE schemaname = current_schema() AND indexname = {0}
                """, indexName)
            : ExistsAsync(db, "SELECT COUNT(*) AS \"Value\" FROM sqlite_master WHERE type = 'index' AND name = {0}", indexName);

    private static async Task<bool> ExistsAsync(AppDbContext db, string sql, string name)
        => await db.Database.SqlQueryRaw<int>(sql, name).SingleAsync() > 0;
}