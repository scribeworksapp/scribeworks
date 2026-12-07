namespace ScribeWorks.WebApi.Tests.Support;

public static class SqlTranslationSqlExpectations
{
    private const string RecordingsWhereSqlite =
        "\"r\".\"UserId\" = @userId AND \"r\".\"DeletedAt\" IS NULL AND \"r\".\"SourceKind\" = @_8__locals1_kind AND (\"r\".\"Title\" LIKE @needle ESCAPE '\\' OR EXISTS (\n" +
        "    SELECT 1\n" +
        "    FROM \"Summaries\" AS \"s\"\n" +
        "    WHERE \"s\".\"RecordingId\" = \"r\".\"Id\" AND EXISTS (\n" +
        "        SELECT 1\n" +
        "        FROM \"SummaryVersions\" AS \"s0\"\n" +
        "        WHERE \"s0\".\"RecordingId\" = \"r\".\"Id\" AND \"s0\".\"Number\" = \"s\".\"CurrentVersionNumber\" AND \"s0\".\"Markdown\" LIKE @needle ESCAPE '\\')))";

    private const string RecordingsWherePostgres =
        "r.\"UserId\" = @userId AND r.\"DeletedAt\" IS NULL AND r.\"SourceKind\" = @_8__locals1_kind AND (r.\"Title\" ILIKE @needle ESCAPE '\\' OR EXISTS (\n" +
        "    SELECT 1\n" +
        "    FROM \"Summaries\" AS s\n" +
        "    WHERE s.\"RecordingId\" = r.\"Id\" AND EXISTS (\n" +
        "        SELECT 1\n" +
        "        FROM \"SummaryVersions\" AS s0\n" +
        "        WHERE s0.\"RecordingId\" = r.\"Id\" AND s0.\"Number\" = s.\"CurrentVersionNumber\" AND s0.\"Markdown\" ILIKE @needle0 ESCAPE '\\')))";

    private const string DeviceSessionsWhereSqlite =
        "\"d\".\"UserId\" = @userId AND \"d\".\"EndedAt\" IS NULL AND \"d\".\"ExpiresAt\" > @now";

    private const string DeviceSessionsWherePostgres =
        "d.\"UserId\" = @userId AND d.\"EndedAt\" IS NULL AND d.\"ExpiresAt\" > @now";

    public static void AssertRecordingsListSql(string sql, bool postgres)
    {
        var where = OuterSqlClauses.OuterWhere(sql).ShouldNotBeNull();
        var orderBy = OuterSqlClauses.OuterOrderBy(sql).ShouldNotBeNull();

        if (postgres)
        {
            OuterSqlClauses.NormalizeWhitespace(where).ShouldBe(OuterSqlClauses.NormalizeWhitespace(RecordingsWherePostgres));
            orderBy.ShouldBe(@"r.""RecordedAt"" DESC");
        }
        else
        {
            OuterSqlClauses.NormalizeWhitespace(where).ShouldBe(OuterSqlClauses.NormalizeWhitespace(RecordingsWhereSqlite));
            orderBy.ShouldBe(@"""r"".""RecordedAt"" DESC");
        }
    }

    public static void AssertDeviceSessionsListSql(string sql, bool postgres)
    {
        var where = OuterSqlClauses.OuterWhere(sql).ShouldNotBeNull();
        var orderBy = OuterSqlClauses.OuterOrderBy(sql).ShouldNotBeNull();

        if (postgres)
        {
            OuterSqlClauses.NormalizeWhitespace(where).ShouldBe(OuterSqlClauses.NormalizeWhitespace(DeviceSessionsWherePostgres));
            orderBy.ShouldBe(@"d.""CreatedAt"" DESC, d.""Id""");
        }
        else
        {
            OuterSqlClauses.NormalizeWhitespace(where).ShouldBe(OuterSqlClauses.NormalizeWhitespace(DeviceSessionsWhereSqlite));
            orderBy.ShouldBe(@"""d"".""CreatedAt"" DESC, ""d"".""Id""");
        }
    }

    public static void AssertAdminPeopleListSql(string sql, bool postgres)
    {
        var orderBy = OuterSqlClauses.OuterOrderBy(sql).ShouldNotBeNull();
        if (postgres)
        {
            orderBy.ShouldBe(
                @"CASE
    WHEN u.""State"" = 'Pending' THEN 0
    WHEN u.""State"" = 'Approved' THEN 1
    ELSE 2
END, u.""CreatedAt"" DESC");
        }
        else
        {
            orderBy.ShouldBe(
                @"CASE
    WHEN ""u"".""State"" = 'Pending' THEN 0
    WHEN ""u"".""State"" = 'Approved' THEN 1
    ELSE 2
END, ""u"".""CreatedAt"" DESC");
        }
    }
}