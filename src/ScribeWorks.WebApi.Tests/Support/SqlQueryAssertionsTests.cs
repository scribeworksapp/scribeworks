namespace ScribeWorks.WebApi.Tests.Support;

[TestFixture]
public class SqlQueryAssertionsTests
{
    [Test]
    public void RecordingsList_WhenSqlOmitsSourceKind_ShouldFail()
    {
        var sql = """
            SELECT "r"."RecordedAt" FROM "Recordings" AS "r"
            WHERE ("r"."Title" LIKE @needle ESCAPE '\')
            ORDER BY "r"."RecordedAt" DESC
            """;

        Should.Throw<ShouldAssertException>(() => SqlQueryAssertions.RecordingsListFilteredAndSorted(sql));
    }

    [Test]
    public void RecordingsList_WhenLikeHitsOnlySummary_ShouldFail()
    {
        var sql = """
            SELECT "r"."RecordedAt" FROM "Recordings" AS "r"
            WHERE "r"."SourceKind" = @kind
              AND EXISTS (
                SELECT 1 FROM "Summaries" AS "s"
                WHERE "s"."RecordingId" = "r"."Id"
                  AND "s"."Markdown" ILIKE @needle)
            ORDER BY "r"."RecordedAt" DESC
            """;

        Should.Throw<ShouldAssertException>(() => SqlQueryAssertions.RecordingsListFilteredAndSorted(sql));
    }

    [Test]
    public void DeviceSessions_WhenExpiryIsReversed_ShouldFail()
    {
        var sql = """
            SELECT * FROM "DeviceSessions" AS "d"
            WHERE "d"."EndedAt" IS NULL AND "d"."ExpiresAt" < @now
            ORDER BY "d"."CreatedAt" DESC
            """;

        Should.Throw<ShouldAssertException>(() => SqlQueryAssertions.DeviceSessionsLiveAndSorted(sql));
    }

    [Test]
    public void DeviceSessions_WhenReversedExpirySitsAfterUnrelatedComparison_ShouldFail()
    {
        var sql = """
            SELECT * FROM "DeviceSessions" AS "d"
            WHERE "d"."EndedAt" IS NULL AND "d"."UserId" > @userId AND "d"."ExpiresAt" < @now
            ORDER BY "d"."CreatedAt" DESC
            """;

        Should.Throw<ShouldAssertException>(() => SqlQueryAssertions.DeviceSessionsLiveAndSorted(sql));
    }

    [Test]
    public void DeviceSessions_WhenNullCheckIsOnWrongColumn_ShouldFail()
    {
        var sql = """
            SELECT * FROM "DeviceSessions" AS "d"
            WHERE "d"."CreatedAt" IS NULL AND "d"."ExpiresAt" > @now
            ORDER BY "d"."CreatedAt" DESC
            """;

        Should.Throw<ShouldAssertException>(() => SqlQueryAssertions.DeviceSessionsLiveAndSorted(sql));
    }

    [Test]
    public void DeviceSessions_WhenFirstSortKeyAscThenOtherDesc_ShouldFail()
    {
        var sql = """
            SELECT * FROM "DeviceSessions" AS "d"
            WHERE "d"."EndedAt" IS NULL AND "d"."ExpiresAt" > @now
            ORDER BY "d"."CreatedAt" ASC, "d"."Id" DESC
            """;

        Should.Throw<ShouldAssertException>(() => SqlQueryAssertions.DeviceSessionsLiveAndSorted(sql));
    }

    [Test]
    public void AdminPeople_WhenOrderKeyIsWrong_ShouldFail()
    {
        var sql = """
            SELECT * FROM "Users" AS "u"
            ORDER BY CASE WHEN "u"."State" = 'Pending' THEN 0 ELSE 1 END, "u"."Name" DESC
            """;

        Should.Throw<ShouldAssertException>(() => SqlQueryAssertions.AdminPeopleSorted(sql));
    }
}