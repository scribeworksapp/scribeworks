using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Tests.Support;

public static class SchemaProbe
{
    public static Task<bool> TableExistsAsync(AppDbContext db, string table)
        => db.Database.IsNpgsql()
            ? ExistsPostgresAsync(db, "SELECT COUNT(*)::int AS \"Value\" FROM information_schema.tables WHERE table_schema = 'public' AND table_name = {0}", table)
            : ExistsSqliteAsync(db, "SELECT COUNT(*) AS \"Value\" FROM sqlite_master WHERE type = 'table' AND name = {0}", table);

    public static Task<bool> IndexExistsAsync(AppDbContext db, string indexName)
        => db.Database.IsNpgsql()
            ? ExistsPostgresAsync(db, "SELECT COUNT(*)::int AS \"Value\" FROM pg_indexes WHERE schemaname = 'public' AND indexname = {0}", indexName)
            : ExistsSqliteAsync(db, "SELECT COUNT(*) AS \"Value\" FROM sqlite_master WHERE type = 'index' AND name = {0}", indexName);

    private static async Task<bool> ExistsPostgresAsync(AppDbContext db, string sql, string name)
        => await db.Database.SqlQueryRaw<int>(sql, name).SingleAsync() > 0;

    private static async Task<bool> ExistsSqliteAsync(AppDbContext db, string sql, string name)
        => await db.Database.SqlQueryRaw<int>(sql, name).SingleAsync() > 0;
}