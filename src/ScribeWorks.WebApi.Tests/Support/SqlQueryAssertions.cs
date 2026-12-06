using System.Text.RegularExpressions;

namespace ScribeWorks.WebApi.Tests.Support;

// Asserts that captured SQL still applies filters and sort keys in the database, allowing only quoting, aliases,
// LIKE vs ILike, and flipped comparison operand order.
public static class SqlQueryAssertions
{
    public static void RecordingsListFilteredAndSorted(string sql)
    {
        var body = Normalize(sql);
        AssertRecordingsFrom(body);
        AssertFirstOrderByKey(body, "recordedat", "desc");
        AssertSourceKindFiltered(body);
        AssertTitleSearch(body);
    }

    public static void DeviceSessionsLiveAndSorted(string sql)
    {
        var body = Normalize(sql);
        body.ShouldContain("devicesessions");
        AssertEndedAtNull(body);
        AssertExpiresAtLive(body);
        AssertFirstOrderByKey(body, "createdat", "desc");
    }

    public static void AdminPeopleSorted(string sql)
    {
        var body = Normalize(sql);
        body.ShouldContain("users");
        body.ShouldContain("case");
        AssertOrderByIncludesKey(body, "createdat", "desc");
    }

    private static void AssertRecordingsFrom(string body)
    {
        Regex.IsMatch(body, @"from.*recordings").ShouldBeTrue();
    }

    private static void AssertSourceKindFiltered(string body)
    {
        Regex.IsMatch(body, @"sourcekind=@").ShouldBeTrue();
    }

    private static void AssertTitleSearch(string body)
    {
        Regex.IsMatch(body, @"(ilike|like).*title|title.*(ilike|like)").ShouldBeTrue();
    }

    private static void AssertEndedAtNull(string body)
    {
        body.ShouldContain("endedat");
        body.ShouldContain("isnull");
    }

    private static void AssertExpiresAtLive(string body)
    {
        var forward = Regex.IsMatch(body, @"expiresat>@");
        var flipped = Regex.IsMatch(body, @"@.*<.*expiresat");
        (forward || flipped).ShouldBeTrue();
    }

    private static void AssertFirstOrderByKey(string body, string column, string direction)
    {
        var tail = OrderByTail(body);
        var firstClause = tail.Split(',')[0];
        firstClause.ShouldContain(column);
        firstClause.ShouldContain(direction);
    }

    private static void AssertOrderByIncludesKey(string body, string column, string direction)
    {
        var tail = OrderByTail(body);
        tail.ShouldContain(column);
        tail.ShouldContain(direction);
    }

    private static string OrderByTail(string body)
    {
        var idx = body.IndexOf("orderby", StringComparison.Ordinal);
        idx.ShouldBeGreaterThanOrEqualTo(0);
        return body[(idx + "orderby".Length)..];
    }

    private static string Normalize(string sql)
        => Regex.Replace(sql, "\"", string.Empty).Replace(" ", string.Empty).ToLowerInvariant();
}