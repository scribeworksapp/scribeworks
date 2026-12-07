namespace ScribeWorks.WebApi.Tests.Support;

[TestFixture]
public class OuterSqlClausesTests
{
    [Test]
    public void OuterWhere_WhenWhereAppearsOnlyInsideStringLiteral_ReturnsNull()
    {
        var sql = """
            SELECT 'note: WHERE fake AND ORDER BY x' AS "label", r."Id"
            FROM "Recordings" AS r
            """;

        OuterSqlClauses.OuterWhere(sql).ShouldBeNull();
        OuterSqlClauses.OuterOrderBy(sql).ShouldBeNull();
    }

    [Test]
    public void OuterWhere_WhenWhereAppearsOnlyInsideQuotedIdentifier_ReturnsNull()
    {
        var sql = """
            SELECT r."WHERE clause"
            FROM "Recordings" AS r
            """;

        OuterSqlClauses.OuterWhere(sql).ShouldBeNull();
    }
}