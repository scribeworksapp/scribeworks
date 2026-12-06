namespace ScribeWorks.WebApi.Features.Agents.Search;

// Sanitises search strings before they are sent as PostgreSQL text parameters.
internal static class PostgresSearchText
{
    public static string ForParameter(string query)
    {
        if (string.IsNullOrEmpty(query))
        {
            return query;
        }

        return query.Contains('\0')
            ? query.Replace('\0', ' ')
            : query;
    }
}