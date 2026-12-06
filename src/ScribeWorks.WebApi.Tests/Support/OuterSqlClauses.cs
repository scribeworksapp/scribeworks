namespace ScribeWorks.WebApi.Tests.Support;

// Reads the outermost query's WHERE and ORDER BY at parenthesis depth 0, ignoring quoted identifiers and string literals.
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
        var order = FindKeyword(sql, "ORDER");
        if (order < 0)
        {
            return null;
        }

        if (!sql.AsSpan(order).StartsWith("ORDER BY", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        var start = order + 8;
        var end = ClauseEnd(sql, start);
        return sql[start..end].Trim();
    }

    public static IReadOnlyList<string> DepthZeroParts(string clause)
    {
        var parts = new List<string>();
        var start = 0;
        var i = 0;
        while (i <= clause.Length)
        {
            if (i < clause.Length && !IsAndOrAtDepthZero(clause, i))
            {
                i++;
                continue;
            }

            var piece = clause[start..i].Trim();
            if (piece.Length > 0)
            {
                parts.Add(piece);
            }

            if (i >= clause.Length)
            {
                break;
            }

            if (MatchesKeyword(clause, i, "AND"))
            {
                i += 3;
            }
            else if (MatchesKeyword(clause, i, "OR"))
            {
                i += 2;
            }

            start = i;
        }

        return parts;
    }

    public static string? DepthZeroPartContaining(string clause, string columnName)
    {
        foreach (var part in DepthZeroParts(clause))
        {
            if (part.Contains(columnName, StringComparison.OrdinalIgnoreCase))
            {
                return part;
            }
        }

        return null;
    }

    private static bool IsAndOrAtDepthZero(string sql, int index)
    {
        return MatchesKeyword(sql, index, "AND") && DepthAt(sql, index) == 0
            || MatchesKeyword(sql, index, "OR") && DepthAt(sql, index) == 0;
    }

    private static int ClauseEnd(string sql, int start)
    {
        for (var i = start; i < sql.Length; i++)
        {
            if (DepthAt(sql, i) != 0)
            {
                continue;
            }

            if (MatchesKeyword(sql, i, "ORDER")
                && sql.AsSpan(i).StartsWith("ORDER BY", StringComparison.OrdinalIgnoreCase))
            {
                return i;
            }

            if (MatchesKeyword(sql, i, "GROUP")
                && sql.AsSpan(i).StartsWith("GROUP BY", StringComparison.OrdinalIgnoreCase))
            {
                return i;
            }

            if (MatchesKeyword(sql, i, "LIMIT") || MatchesKeyword(sql, i, "OFFSET") || MatchesKeyword(sql, i, "FETCH"))
            {
                return i;
            }
        }

        return sql.Length;
    }

    private static int FindKeyword(string sql, string keyword)
    {
        for (var i = 0; i < sql.Length; i++)
        {
            if (DepthAt(sql, i) != 0)
            {
                continue;
            }

            if (!MatchesKeyword(sql, i, keyword))
            {
                continue;
            }

            if (keyword == "ORDER" && !sql.AsSpan(i).StartsWith("ORDER BY", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            return i;
        }

        return -1;
    }

    private static bool MatchesKeyword(string sql, int index, string keyword)
    {
        if (index + keyword.Length > sql.Length)
        {
            return false;
        }

        if (!sql.AsSpan(index, keyword.Length).Equals(keyword, StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        var before = index == 0 || !char.IsLetterOrDigit(sql[index - 1]);
        var after = index + keyword.Length >= sql.Length || !char.IsLetterOrDigit(sql[index + keyword.Length]);
        return before && after;
    }

    private static int DepthAt(string sql, int index)
    {
        var depth = 0;
        var i = 0;
        while (i < index)
        {
            i = SkipLiteral(sql, i, out var advanced);
            if (advanced)
            {
                continue;
            }

            if (sql[i] == '(')
            {
                depth++;
            }
            else if (sql[i] == ')')
            {
                depth--;
            }

            i++;
        }

        return depth;
    }

    private static int SkipLiteral(string sql, int i, out bool advanced)
    {
        advanced = false;
        if (sql[i] == '\'')
        {
            i++;
            while (i < sql.Length)
            {
                if (sql[i] == '\'' && i + 1 < sql.Length && sql[i + 1] == '\'')
                {
                    i += 2;
                    continue;
                }

                if (sql[i] == '\'')
                {
                    i++;
                    break;
                }

                i++;
            }

            advanced = true;
            return i;
        }

        if (sql[i] == '"')
        {
            i++;
            while (i < sql.Length)
            {
                if (sql[i] == '"' && i + 1 < sql.Length && sql[i + 1] == '"')
                {
                    i += 2;
                    continue;
                }

                if (sql[i] == '"')
                {
                    i++;
                    break;
                }

                i++;
            }

            advanced = true;
            return i;
        }

        return i;
    }
}