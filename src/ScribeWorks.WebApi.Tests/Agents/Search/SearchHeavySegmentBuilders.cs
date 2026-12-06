namespace ScribeWorks.WebApi.Tests.Agents.Search;

internal static class SearchHeavySegmentBuilders
{
    public static string RepeatedToken(int count, string token, string marker)
        => string.Join(' ', Enumerable.Repeat(token, count)) + ' ' + marker;

    public static string SeveralRepeatedLongTokens(int tokenCount, int repeatsEach, string marker)
    {
        var tokens = Enumerable.Range(1, tokenCount).Select(i => $"big{i}" + new string('b', 2038)).ToList();
        var parts = new List<string>();
        foreach (var token in tokens)
        {
            parts.AddRange(Enumerable.Repeat(token, repeatsEach));
        }

        parts.Add(marker);
        return string.Join(' ', parts);
    }

    public static string DistinctPlusRepeats(int distinctCount, int repeatCount, string marker)
    {
        // Short distinct tokens so 550 lexemes plus repeats and an end marker stay inside the tsvector budget.
        var distinct = Enumerable.Range(1, distinctCount).Select(i => $"d{i:D4}").ToList();
        return string.Join(' ', distinct)
            + ' '
            + string.Join(' ', Enumerable.Repeat(distinct[0], repeatCount))
            + ' '
            + marker;
    }
}