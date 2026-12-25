using System.Text.Json;
using System.Text.RegularExpressions;
using ScribeWorks.WebApi.Features.Cleanup.Engine;

namespace Scr1759.Runner;

// SCR-1755 under test: today's check, then two rules that can only refuse more.
//   length: the clean line is longer than factor x the raw line + extra (in code points).
//   negations: in Light and Verbatim, as with figures (and Polished too when polishedNegations is set).
// Options: {"factor": 2, "extra": 40, "negations": "none" | "number" | "set", "polishedNegations": false}.
public sealed class LoopAndNegationGuard : IGuard
{
    private static readonly HashSet<string> Negations = new(StringComparer.Ordinal)
    {
        "not", "no", "never", "none", "nothing", "nobody", "neither", "nor", "without",
    };

    // All of these are read as "not", so that "don't" and "do not", or "can not" and "cannot", are the same.
    private static readonly HashSet<string> Contracted = new(StringComparer.Ordinal)
    {
        "cannot", "cant", "dont", "doesnt", "didnt", "isnt", "arent", "wasnt", "werent", "hasnt", "havent", "hadnt",
        "wont", "wouldnt", "couldnt", "shouldnt", "mustnt", "neednt", "shant", "aint", "mightnt", "darent", "oughtnt",
    };

    private static readonly Regex LatinWord = new(@"[A-Za-z]+(?:['’ʼ‘`´][A-Za-z]+)*", RegexOptions.CultureInvariant);

    // อย่าง ("kind, way") is not อย่า ("don't"). มิ sits inside many words, so it counts only in the formal negations
    // มิได้, มิใช่, มิอาจ and มิควร. ไม่ได้ is counted as its ไม่.
    private static readonly (string Name, Regex Pattern)[] Thai =
    [
        ("ไม่", new Regex("ไม่", RegexOptions.CultureInvariant)),
        ("อย่า", new Regex("อย่า(?!ง)", RegexOptions.CultureInvariant)),
        ("มิ", new Regex("มิ(?=ได้|ใช่|อาจ|ควร)", RegexOptions.CultureInvariant)),
        ("ห้าม", new Regex("ห้าม", RegexOptions.CultureInvariant)),
    ];

    public string Name => "loop-and-negation";

    public (bool Keep, string Reason) Judge(string raw, string clean, CleanupMode mode, JsonElement options)
    {
        if (!MeaningGuard.Keep(raw, clean, mode))
        {
            return (false, "app");
        }
        var factor = options.TryGetProperty("factor", out var f) ? f.GetDouble() : 2.0;
        var extra = options.TryGetProperty("extra", out var e) ? e.GetInt32() : 40;
        if (clean.EnumerateRunes().Count() > factor * raw.EnumerateRunes().Count() + extra)
        {
            return (false, "too-long");
        }
        var polished = options.TryGetProperty("polishedNegations", out var p) && p.GetBoolean();
        if (mode == CleanupMode.Polished && !polished)
        {
            return (true, "kept");
        }
        var variant = options.TryGetProperty("negations", out var v) ? v.GetString() : "none";
        var before = Find(raw);
        var after = Find(clean);
        var same = variant switch
        {
            "none" => (before.Count == 0) == (after.Count == 0),
            "number" => before.Count == after.Count,
            "set" => before.ToHashSet(StringComparer.Ordinal).SetEquals(after),
            _ => throw new InvalidOperationException($"unknown negations variant '{variant}'"),
        };
        if (same)
        {
            return (true, "kept");
        }
        return (false, after.Count < before.Count ? "negation-lost" : after.Count > before.Count ? "negation-added" : "negation-changed");
    }

    private static List<string> Find(string text)
    {
        var found = new List<string>();
        foreach (Match match in LatinWord.Matches(text))
        {
            var word = match.Value.ToLowerInvariant();
            var bare = string.Concat(word.Where(char.IsAsciiLetter));
            if ((bare.Length < word.Length && bare.EndsWith("nt", StringComparison.Ordinal) && word[^1] == 't' && word[^3] == 'n')
                || Contracted.Contains(bare))
            {
                found.Add("not");
            }
            else if (Negations.Contains(bare))
            {
                found.Add(bare);
            }
        }
        foreach (var (name, pattern) in Thai)
        {
            found.AddRange(Enumerable.Repeat(name, pattern.Matches(text).Count));
        }
        return found;
    }
}
