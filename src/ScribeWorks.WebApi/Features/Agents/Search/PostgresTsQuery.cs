using System.Text;

namespace ScribeWorks.WebApi.Features.Agents.Search;

// Turns searchable words into a Postgres simple-configuration tsquery (ANDed lexemes), using the same token rules as FTS5.
public static class PostgresTsQuery
{
    public static string? Match(string query)
    {
        var terms = Fts5Query.Terms(query);
        if (terms.Count == 0)
        {
            return null;
        }

        var parts = new List<string>();
        foreach (var term in terms)
        {
            var lexeme = Lexeme(term);
            if (lexeme.Length > 0)
            {
                parts.Add(lexeme);
            }
        }

        return parts.Count == 0 ? null : string.Join(" & ", parts);
    }

    private static string Lexeme(string term)
    {
        var folded = SearchDiacritics.AsciiDowncase(SearchDiacritics.Fold(term));
        var cleaned = new StringBuilder(folded.Length);
        foreach (var character in folded)
        {
            if (character is '&' or '|' or '!' or '(' or ')' or ':' or '\'' or '"')
            {
                continue;
            }

            cleaned.Append(character);
        }

        if (cleaned.Length == 0)
        {
            return string.Empty;
        }

        return $"'{cleaned.ToString().Replace("'", "''", StringComparison.Ordinal)}'";
    }
}