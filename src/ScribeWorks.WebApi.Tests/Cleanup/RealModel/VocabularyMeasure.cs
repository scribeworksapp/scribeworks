namespace ScribeWorks.WebApi.Tests.Cleanup.RealModel;

/// <summary>How one vocabulary term fared: occurrences in the expected text and how many of them the clean text spells right.</summary>
public sealed record TermScore(string Term, int Expected, int Right);

/// <summary>The score of one transcript. Rate is 1 when the expected text has no term at all (nothing to get wrong).</summary>
public sealed record MeasureResult(IReadOnlyList<TermScore> Terms)
{
    public int Expected => Terms.Sum(t => t.Expected);

    public int Right => Terms.Sum(t => t.Right);

    public double Rate => Expected == 0 ? 1 : (double)Right / Expected;

    public static MeasureResult Combine(IEnumerable<MeasureResult> results)
        => new([.. results.SelectMany(r => r.Terms)
            .GroupBy(t => t.Term, StringComparer.Ordinal)
            .Select(g => new TermScore(g.Key, g.Sum(t => t.Expected), g.Sum(t => t.Right)))]);
}

/// <summary>
/// The vocabulary Measure: for each term, count its occurrences in the expected text and how many of them the clean text spells
/// right (same letters, same case). Clean text can only earn as many hits for a term as the expected text has occurrences, so
/// a term the model sprinkles in extra places does not hide a miss. Latin letters and digits at a term's edge must not touch
/// another Latin letter or digit, so "Go" is not found inside "Google"; scripts without spaces match as plain substrings.
/// </summary>
public static class VocabularyMeasure
{
    public static MeasureResult Measure(IEnumerable<string> terms, string expectedText, string cleanText)
    {
        var scores = terms.Distinct(StringComparer.Ordinal)
            .Select(term =>
            {
                var expected = Count(expectedText, term);
                return new TermScore(term, expected, Math.Min(expected, Count(cleanText, term)));
            })
            .ToList();
        return new MeasureResult(scores);
    }

    public static int Count(string text, string term)
    {
        if (term.Length == 0)
        {
            return 0;
        }

        var count = 0;
        var from = 0;
        while (from <= text.Length - term.Length)
        {
            var at = text.IndexOf(term, from, StringComparison.Ordinal);
            if (at < 0)
            {
                break;
            }

            var before = at > 0 && IsAsciiWord(term[0]) && IsAsciiWord(text[at - 1]);
            var afterAt = at + term.Length;
            var after = afterAt < text.Length && IsAsciiWord(term[^1]) && IsAsciiWord(text[afterAt]);
            if (!before && !after)
            {
                count++;
            }

            from = at + 1;
        }

        return count;
    }

    private static bool IsAsciiWord(char c) => char.IsAsciiLetterOrDigit(c);
}
