using System.Text.RegularExpressions;

namespace ScribeWorks.WebApi.Tests.Support;

// Reads the outermost query's WHERE and ORDER BY at parenthesis depth 0, outside quoted identifiers and literals.
public static class OuterSqlClauses
{
    public static string? OuterWhere(string sql)
    {
        var where = FindKeyword(sql, "WHERE");
        if (where < 0)
        {
            return null;
        }

        var start = where + 5;
        var end = ClauseEnd(sql, start);
        return sql[start..end].Trim();
    }

    public static string? OuterOrderBy(string sql)
    {
        var order = FindKeyword(sql, "ORDER BY");
        if (order < 0)
        {
            return null;
        }

        var start = order + 8;
        var end = ClauseEnd(sql, start);
        return sql[start..end].Trim();
    }

    public static string NormalizeWhitespace(string clause)
        => Regex.Replace(clause.Trim(), @"\s+", " ", RegexOptions.CultureInvariant);

    private static int ClauseEnd(string sql, int start)
    {
        ScanTo(sql, start, out var depth, out var quote);
        for (var i = start; i < sql.Length;)
        {
            if (depth == 0 && quote == QuoteKind.None
                && (TryKeywordAt(sql, i, "ORDER BY") || TryKeywordAt(sql, i, "GROUP BY")
                    || TryKeywordAt(sql, i, "LIMIT") || TryKeywordAt(sql, i, "OFFSET") || TryKeywordAt(sql, i, "FETCH")))
            {
                return i;
            }

            Step(sql, ref i, ref depth, ref quote);
            i++;
        }

        return sql.Length;
    }

    private static int FindKeyword(string sql, string keyword)
    {
        ScanTo(sql, 0, out var depth, out var quote);
        for (var i = 0; i < sql.Length;)
        {
            if (depth == 0 && quote == QuoteKind.None && TryKeywordAt(sql, i, keyword))
            {
                return i;
            }

            Step(sql, ref i, ref depth, ref quote);
            i++;
        }

        return -1;
    }

    private static void ScanTo(string sql, int index, out int depth, out QuoteKind quote)
    {
        depth = 0;
        quote = QuoteKind.None;
        for (var i = 0; i < index;)
        {
            Step(sql, ref i, ref depth, ref quote);
            i++;
        }
    }

    private static void Step(string sql, ref int i, ref int depth, ref QuoteKind quote)
    {
        var c = sql[i];
        if (quote != QuoteKind.None)
        {
            if (quote == QuoteKind.Single && c == '\'')
            {
                if (i + 1 < sql.Length && sql[i + 1] == '\'')
                {
                    i++;
                    return;
                }

                quote = QuoteKind.None;
                return;
            }

            if (quote == QuoteKind.Double && c == '"')
            {
                if (i + 1 < sql.Length && sql[i + 1] == '"')
                {
                    i++;
                    return;
                }

                quote = QuoteKind.None;
                return;
            }

            if (quote == QuoteKind.Backtick && c == '`')
            {
                quote = QuoteKind.None;
                return;
            }

            if (quote == QuoteKind.Bracket && c == ']')
            {
                quote = QuoteKind.None;
                return;
            }

            return;
        }

        switch (c)
        {
            case '\'':
                quote = QuoteKind.Single;
                return;
            case '"':
                quote = QuoteKind.Double;
                return;
            case '`':
                quote = QuoteKind.Backtick;
                return;
            case '[':
                quote = QuoteKind.Bracket;
                return;
            case '(':
                depth++;
                return;
            case ')':
                depth--;
                return;
        }
    }

    private static bool TryKeywordAt(string sql, int index, string keyword)
    {
        if (index + keyword.Length > sql.Length)
        {
            return false;
        }

        if (!sql.AsSpan(index, keyword.Length).Equals(keyword, StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        var before = index == 0 || !IsIdentifierPart(sql[index - 1]);
        var after = index + keyword.Length >= sql.Length || !IsIdentifierPart(sql[index + keyword.Length]);
        return before && after;
    }

    private static bool IsIdentifierPart(char c)
        => char.IsLetterOrDigit(c) || c is '_' or '$';

    private enum QuoteKind
    {
        None,
        Single,
        Double,
        Backtick,
        Bracket,
    }
}