namespace ScribeWorks.WebApi.Tests.Support;

[TestFixture]
public class SqlQueryAssertionsTests
{
  [Test]
  public void RecordingsList_WhenSourceKindOnlyInProjection_ShouldFail()
  {
    var sql = """
      SELECT (SELECT "r"."SourceKind" FROM "Recordings" AS "r" WHERE "r"."Id" = "x"."Id") AS "sk",
      "r"."RecordedAt"
      FROM "Recordings" AS "r"
      WHERE "r"."Title" LIKE @needle
      ORDER BY "r"."RecordedAt" DESC
      """;

    Should.Throw<ShouldAssertException>(() => SqlTranslationSqlExpectations.AssertRecordingsListSql(sql, postgres: true));
  }

  [Test]
  public void RecordingsList_WhenTitleLikeOnlyInSubqueryWhere_ShouldFail()
  {
    var sql = """
      SELECT "r"."RecordedAt" FROM "Recordings" AS "r"
      WHERE "r"."SourceKind" = @kind
        AND EXISTS (
          SELECT 1 FROM "Summaries" AS "s"
          WHERE "s"."RecordingId" = "r"."Id" AND "s"."Markdown" ILIKE @needle)
      ORDER BY "r"."RecordedAt" DESC
      """;

    Should.Throw<ShouldAssertException>(() => SqlTranslationSqlExpectations.AssertRecordingsListSql(sql, postgres: true));
  }

  [Test]
  public void RecordingsList_WhenWrongSortDirection_ShouldFail()
  {
    var sql = """
      SELECT "r"."RecordedAt" FROM "Recordings" AS "r"
      WHERE "r"."SourceKind" = @kind AND "r"."Title" ILIKE @needle
      ORDER BY "r"."RecordedAt" ASC
      """;

    Should.Throw<ShouldAssertException>(() => SqlTranslationSqlExpectations.AssertRecordingsListSql(sql, postgres: true));
  }

  [Test]
  public void DeviceSessions_WhenExpiryOnlyInSubquery_ShouldFail()
  {
    var sql = """
      SELECT * FROM "DeviceSessions" AS "d"
      WHERE "d"."EndedAt" IS NULL
        AND EXISTS (SELECT 1 FROM "DeviceSessions" AS "x" WHERE "x"."ExpiresAt" > @now AND "x"."Id" = "d"."Id")
      ORDER BY "d"."CreatedAt" DESC, "d"."Id"
      """;

    Should.Throw<ShouldAssertException>(() => SqlTranslationSqlExpectations.AssertDeviceSessionsListSql(sql, postgres: true));
  }

  [Test]
  public void DeviceSessions_WhenEndedAtCheckOnWrongColumn_ShouldFail()
  {
    var sql = """
      SELECT * FROM "DeviceSessions" AS "d"
      WHERE "d"."CreatedAt" IS NULL AND "d"."ExpiresAt" > @now
      ORDER BY "d"."CreatedAt" DESC, "d"."Id"
      """;

    Should.Throw<ShouldAssertException>(() => SqlTranslationSqlExpectations.AssertDeviceSessionsListSql(sql, postgres: true));
  }

  [Test]
  public void AdminPeople_WhenCreatedAtAscAndEmailDesc_ShouldFail()
  {
    var sql = """
      SELECT * FROM "Users" AS "u"
      ORDER BY CASE WHEN "u"."State" = 'Pending' THEN 0 ELSE 1 END, "u"."CreatedAt" ASC, "u"."Email" DESC
      """;

    Should.Throw<ShouldAssertException>(() => SqlTranslationSqlExpectations.AssertAdminPeopleListSql(sql, postgres: true));
  }
}