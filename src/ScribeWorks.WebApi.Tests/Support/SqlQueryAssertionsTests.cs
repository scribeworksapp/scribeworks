namespace ScribeWorks.WebApi.Tests.Support;

[TestFixture]
public class SqlQueryAssertionsTests
{
    private const string RecordingsWherePostgres =
        "r.\"UserId\" = @userId AND r.\"DeletedAt\" IS NULL AND r.\"SourceKind\" = @_8__locals1_kind AND (r.\"Title\" ILIKE @needle ESCAPE '\\' OR EXISTS (SELECT 1 FROM \"Summaries\" AS s WHERE s.\"RecordingId\" = r.\"Id\" AND EXISTS (SELECT 1 FROM \"SummaryVersions\" AS s0 WHERE s0.\"RecordingId\" = r.\"Id\" AND s0.\"Number\" = s.\"CurrentVersionNumber\" AND s0.\"Markdown\" ILIKE @needle0 ESCAPE '\\')))";

    private const string RecordingsOrderPostgres = "r.\"RecordedAt\" DESC";

    [Test]
    public void RecordingsList_WhenOuterWhereOnlyInStringLiteral_ShouldFail()
    {
        var sql = $"""
            SELECT 'WHERE {RecordingsWherePostgres.Replace("'", "''", StringComparison.Ordinal)}' AS note, r."RecordedAt"
            FROM "Recordings" AS r
            ORDER BY {RecordingsOrderPostgres}
            """;

        OuterSqlClauses.OuterWhere(sql).ShouldBeNull();
        Should.Throw<ShouldAssertException>(() => SqlTranslationSqlExpectations.AssertRecordingsListSql(sql, postgres: true));
    }

    [Test]
    public void RecordingsList_WhenSourceKindOnlyInProjection_ShouldFail()
    {
        var sql = $"""
            SELECT (SELECT r."SourceKind" FROM "Recordings" AS inner_r WHERE inner_r."Id" = r."Id") AS sk, r."RecordedAt"
            FROM "Recordings" AS r
            WHERE r."Title" ILIKE @needle ESCAPE '\' AND (r."Title" ILIKE @needle ESCAPE '\' OR EXISTS (
                SELECT 1 FROM "Summaries" AS s WHERE s."RecordingId" = r."Id"))
            ORDER BY {RecordingsOrderPostgres}
            """;

        Should.Throw<ShouldAssertException>(() => SqlTranslationSqlExpectations.AssertRecordingsListSql(sql, postgres: true));
    }

    [Test]
    public void RecordingsList_WhenTitleLikeOnlyInSubqueryWhere_ShouldFail()
    {
        var sql = $"""
            SELECT r."RecordedAt" FROM "Recordings" AS r
            WHERE r."UserId" = @userId AND r."DeletedAt" IS NULL AND r."SourceKind" = @_8__locals1_kind
              AND EXISTS (
                SELECT 1 FROM "Summaries" AS s
                WHERE s."RecordingId" = r."Id" AND s."Markdown" ILIKE @needle0 ESCAPE '\')
            ORDER BY {RecordingsOrderPostgres}
            """;

        Should.Throw<ShouldAssertException>(() => SqlTranslationSqlExpectations.AssertRecordingsListSql(sql, postgres: true));
    }

    [Test]
    public void RecordingsList_WhenWrongSortDirection_ShouldFail()
    {
        var sql = $"""
            SELECT r."RecordedAt" FROM "Recordings" AS r
            WHERE {RecordingsWherePostgres}
            ORDER BY r."RecordedAt" ASC
            """;

        Should.Throw<ShouldAssertException>(() => SqlTranslationSqlExpectations.AssertRecordingsListSql(sql, postgres: true));
    }

    [Test]
    public void DeviceSessions_WhenTopLevelAndIsOr_ShouldFail()
    {
        var sql = """
            SELECT d."Id"
            FROM "DeviceSessions" AS d
            WHERE d."UserId" = @userId OR d."EndedAt" IS NULL OR d."ExpiresAt" > @now
            ORDER BY d."CreatedAt" DESC, d."Id"
            """;

        Should.Throw<ShouldAssertException>(() => SqlTranslationSqlExpectations.AssertDeviceSessionsListSql(sql, postgres: true));
    }

    [Test]
    public void DeviceSessions_WhenExpiryOnlyInSubquery_ShouldFail()
    {
        var sql = """
            SELECT d."Id" FROM "DeviceSessions" AS d
            WHERE d."UserId" = @userId AND d."EndedAt" IS NULL
              AND EXISTS (SELECT 1 FROM "DeviceSessions" AS x WHERE x."ExpiresAt" > @now AND x."Id" = d."Id")
            ORDER BY d."CreatedAt" DESC, d."Id"
            """;

        Should.Throw<ShouldAssertException>(() => SqlTranslationSqlExpectations.AssertDeviceSessionsListSql(sql, postgres: true));
    }

    [Test]
    public void DeviceSessions_WhenEndedAtCheckOnWrongColumn_ShouldFail()
    {
        var sql = """
            SELECT d."Id" FROM "DeviceSessions" AS d
            WHERE d."UserId" = @userId AND d."CreatedAt" IS NULL AND d."ExpiresAt" > @now
            ORDER BY d."CreatedAt" DESC, d."Id"
            """;

        Should.Throw<ShouldAssertException>(() => SqlTranslationSqlExpectations.AssertDeviceSessionsListSql(sql, postgres: true));
    }

    [Test]
    public void AdminPeople_WhenCreatedAtAscAndEmailDesc_ShouldFail()
    {
        var sql = """
            SELECT u."Id" FROM "Users" AS u
            ORDER BY CASE WHEN u."State" = 'Pending' THEN 0 ELSE 1 END, u."CreatedAt" ASC, u."Email" DESC
            """;

        Should.Throw<ShouldAssertException>(() => SqlTranslationSqlExpectations.AssertAdminPeopleListSql(sql, postgres: true));
    }
}