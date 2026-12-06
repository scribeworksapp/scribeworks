namespace ScribeWorks.WebApi.Tests.Support;

public static class SqlTranslationSqlExpectations
{
    private const string RecordingsTitlePredicateSqlite =
        "(\"r\".\"Title\" LIKE @needle ESCAPE '\\' OR EXISTS (\n" +
        "    SELECT 1\n" +
        "    FROM \"Summaries\" AS \"s\"\n" +
        "    WHERE \"s\".\"RecordingId\" = \"r\".\"Id\" AND EXISTS (\n" +
        "        SELECT 1\n" +
        "        FROM \"SummaryVersions\" AS \"s0\"\n" +
        "        WHERE \"s0\".\"RecordingId\" = \"r\".\"Id\" AND \"s0\".\"Number\" = \"s\".\"CurrentVersionNumber\" AND \"s0\".\"Markdown\" LIKE @needle ESCAPE '\\')))";

    private const string RecordingsTitlePredicatePostgres =
        "(r.\"Title\" ILIKE @needle ESCAPE '\\' OR EXISTS (\n" +
        "    SELECT 1\n" +
        "    FROM \"Summaries\" AS s\n" +
        "    WHERE s.\"RecordingId\" = r.\"Id\" AND EXISTS (\n" +
        "        SELECT 1\n" +
        "        FROM \"SummaryVersions\" AS s0\n" +
        "        WHERE s0.\"RecordingId\" = r.\"Id\" AND s0.\"Number\" = s.\"CurrentVersionNumber\" AND s0.\"Markdown\" ILIKE @needle0 ESCAPE '\\')))";

    public static void AssertRecordingsListSql(string sql, bool postgres)
    {
        var where = OuterSqlClauses.OuterWhere(sql).ShouldNotBeNull();
        var orderBy = OuterSqlClauses.OuterOrderBy(sql).ShouldNotBeNull();
        var parts = OuterSqlClauses.DepthZeroParts(where);

        if (postgres)
        {
            OuterSqlClauses.DepthZeroPartContaining(where, "SourceKind").ShouldBe(@"r.""SourceKind"" = @_8__locals1_kind");
            parts[parts.Count - 1].ShouldBe(RecordingsTitlePredicatePostgres);
            orderBy.ShouldBe(@"r.""RecordedAt"" DESC");
        }
        else
        {
            OuterSqlClauses.DepthZeroPartContaining(where, "SourceKind").ShouldBe(@"""r"".""SourceKind"" = @_8__locals1_kind");
            parts[parts.Count - 1].ShouldBe(RecordingsTitlePredicateSqlite);
            orderBy.ShouldBe(@"""r"".""RecordedAt"" DESC");
        }
    }

    public static void AssertDeviceSessionsListSql(string sql, bool postgres)
    {
        var where = OuterSqlClauses.OuterWhere(sql).ShouldNotBeNull();
        var orderBy = OuterSqlClauses.OuterOrderBy(sql).ShouldNotBeNull();

        if (postgres)
        {
            OuterSqlClauses.DepthZeroPartContaining(where, "EndedAt").ShouldBe(@"d.""EndedAt"" IS NULL");
            OuterSqlClauses.DepthZeroPartContaining(where, "ExpiresAt").ShouldBe(@"d.""ExpiresAt"" > @now");
            orderBy.ShouldBe(@"d.""CreatedAt"" DESC, d.""Id""");
        }
        else
        {
            OuterSqlClauses.DepthZeroPartContaining(where, "EndedAt").ShouldBe(@"""d"".""EndedAt"" IS NULL");
            OuterSqlClauses.DepthZeroPartContaining(where, "ExpiresAt").ShouldBe(@"""d"".""ExpiresAt"" > @now");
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