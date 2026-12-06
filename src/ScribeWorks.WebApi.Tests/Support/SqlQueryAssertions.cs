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
        AssertTitleLikeOnTitleColumn(body);
    }

    public static void DeviceSessionsLiveAndSorted(string sql)
    {
        var body = Normalize(sql);
        body.ShouldContain("devicesessions");
        AssertEndedAtIsNull(body);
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
        WhereClauses(body).Any(c => Regex.IsMatch(c, @"sourcekind=@")).ShouldBeTrue();
    }

    private static void AssertTitleLikeOnTitleColumn(string body)
    {
        WhereClauses(body).Any(c => c.Contains("title", StringComparison.Ordinal)
            && (c.Contains("like", StringComparison.Ordinal) || c.Contains("ilike", StringComparison.Ordinal)))
            .ShouldBeTrue();
    }

    private static void AssertEndedAtIsNull(string body)
    {
        WhereClauses(body).Any(c => c.Contains("endedat", StringComparison.Ordinal) && c.Contains("isnull", StringComparison.Ordinal))
            .ShouldBeTrue();
    }

    private static void AssertExpiresAtLive(string body)
    {
        var expiresClauses = WhereClauses(body).Where(c => c.Contains("expiresat", StringComparison.Ordinal)).ToList();
        expiresClauses.Count.ShouldBeGreaterThan(0);
        expiresClauses.Any(IsLiveExpiryClause).ShouldBeTrue();
    }

    private static bool IsLiveExpiryClause(string clause)
    {
        if (Regex.IsMatch(clause, @"expiresat>@"))
        {
            return true;
        }

        return Regex.IsMatch(clause, @"@.*<.*expiresat");
    }

    private static void AssertFirstOrderByKey(string body, string column, string direction)
    {
        var firstClause = OrderByTail(body).Split(',')[0];
        firstClause.ShouldContain(column);
        firstClause.ShouldContain(direction);
        if (direction == "desc")
        {
            firstClause.ShouldNotContain("asc");
        }
    }

    private static void AssertOrderByIncludesKey(string body, string column, string direction)
    {
        var tail = OrderByTail(body);
        tail.ShouldContain(column);
        tail.ShouldContain(direction);
    }

    private static IEnumerable<string> WhereClauses(string body)
    {
        var w = body.IndexOf("where", StringComparison.Ordinal);
        w.ShouldBeGreaterThanOrEqualTo(0);
        var start = w + "where".Length;
        var order = body.IndexOf("orderby", start, StringComparison.Ordinal);
        var slice = order < 0 ? body[start..] : body[start..order];
        foreach (var chunk in slice.Split(")and(", StringSplitOptions.RemoveEmptyEntries))
        {
            yield return chunk.Trim('(', ')');
        }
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