namespace ScribeWorks.WebApi.Features.Cleanup.Engine;

// Words Light and Polished may drop without changing what was said. The meaning guard does not count them as lost.
// English only for now; other languages have none, so for them the guard counts every word.
public static class Fillers
{
    private static readonly HashSet<string> Words = new(StringComparer.Ordinal)
    {
        "um", "umm", "uh", "uhh", "uhm", "er", "erm", "ah", "eh", "hmm", "mm", "mmm", "mhm",
        "like", "basically", "literally", "actually", "just", "well", "so", "okay", "ok", "yeah", "kinda", "sorta",
    };

    // The word must already be lower-case, without punctuation.
    public static bool Contains(string word) => Words.Contains(word);
}
