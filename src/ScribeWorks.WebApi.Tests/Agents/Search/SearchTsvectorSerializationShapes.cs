namespace ScribeWorks.WebApi.Tests.Agents.Search;

internal static class SearchTsvectorSerializationShapes
{
    public static IEnumerable<string> AdversarialSegments()
    {
        yield return SearchHeavySegmentBuilders.RepeatedToken(514, new string('a', 2046), "m514end");
        yield return SearchHeavySegmentBuilders.SeveralRepeatedLongTokens(5, 300, "multimarker");
        yield return SearchHeavySegmentBuilders.DistinctPlusRepeats(550, 300, "mixmarker");
        yield return SearchHeavySegmentBuilders.RepeatedToken(20_000, "same", "finalmarker");
        yield return string.Join(' ', Enumerable.Repeat("dup" + new string('a', 2040), 500)) + " afterduplicates";
        yield return BuildBudgetOverflowSegment();
        yield return string.Join(' ', Enumerable.Range(1, 550).Select(i => $"back{i:D4}" + new string('b', 2030)));
        yield return BuildDeterministicSampleSegment();
        yield return SearchHeavySegmentBuilders.RepeatedToken(500, new string('z', 2046), "zmarker500");
    }

    public static IEnumerable<string> SeededGeneratorSegments()
    {
        var rng = new Random(12_345);
        for (var i = 0; i < 48; i++)
        {
            var head = $"head{i:D3}";
            var tail = $"tail{i:D3}";
            var terms = new List<string> { head };
            var pieces = rng.Next(8, 60);
            for (var p = 0; p < pieces; p++)
            {
                terms.Add(rng.Next(6) switch
                {
                    0 => $"s{p}",
                    1 => new string('m', rng.Next(20, 400)),
                    2 => new string('l', rng.Next(500, 2046)),
                    3 => terms[rng.Next(terms.Count)],
                    4 => $"big{p}" + new string('x', rng.Next(100, 1800)),
                    _ => $"w{p}",
                });
            }

            terms.Add(tail);
            yield return string.Join(' ', terms);
        }

        yield return BuildDeterministicSampleSegment();
    }

    private static string BuildBudgetOverflowSegment()
    {
        var terms = new List<string> { "findfirst" };
        terms.AddRange(Enumerable.Range(2, 548).Select(i => $"big{i:D4}" + new string('x', 2030)));
        terms.Add("findlast");
        return string.Join(' ', terms);
    }

    private static string BuildDeterministicSampleSegment()
    {
        var terms = new List<string>();
        for (var i = 0; i < 12; i++)
        {
            terms.Add($"head{i:D2}");
            terms.AddRange(Enumerable.Repeat(new string('l', 2046), 3));
            terms.AddRange(Enumerable.Repeat($"mid{i}", 200));
        }

        terms.Add("seedsentinel");
        return string.Join(' ', terms);
    }
}