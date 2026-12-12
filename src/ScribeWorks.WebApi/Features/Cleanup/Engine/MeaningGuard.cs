using System.Text;
using ScribeWorks.WebApi.Features.Vocabulary;

namespace ScribeWorks.WebApi.Features.Cleanup.Engine;

// Decides whether a cleaned segment still says what the raw one said (D13): the share of the raw segment's content words
// (lower-cased, punctuation stripped, fillers removed) that are still in the clean text. Callers apply the vocabulary to both
// texts first, so a heard-as form counts as its write-as. Text without spaces (Thai, Han, kana ...) compares character
// bigrams instead, after removing its filler phrases.
public static class MeaningGuard
{
    // Wave 2 tunes these on real model output.
    public const double VERBATIM_THRESHOLD = 0.9;
    public const double LIGHT_THRESHOLD = 0.75;
    public const double POLISHED_THRESHOLD = 0.55;

    public static double ThresholdFor(CleanupMode mode) => mode switch
    {
        CleanupMode.Verbatim => VERBATIM_THRESHOLD,
        CleanupMode.Light => LIGHT_THRESHOLD,
        _ => POLISHED_THRESHOLD,
    };

    public static bool Keep(string raw, string clean, CleanupMode mode)
    {
        var spaceless = HasSpacelessScript(raw) || HasSpacelessScript(clean);
        var rawUnits = spaceless ? Bigrams(Fillers.RemoveSpacelessPhrases(raw)) : ContentWords(raw);
        if (rawUnits.Count == 0)
        {
            return true;
        }
        var cleanUnits = (spaceless ? Bigrams(Fillers.RemoveSpacelessPhrases(clean)) : Words(clean)).ToHashSet(StringComparer.Ordinal);
        var kept = rawUnits.Count(cleanUnits.Contains);
        return (double)kept / rawUnits.Count >= ThresholdFor(mode);
    }

    // A listed term that stands in the raw text (after the vocabulary pass) must still stand in the clean text, spelt as listed.
    // A model that swaps a name for another, or shortens one, loses the line to the raw text even when most words survive.
    public static bool KeepsTerms(string raw, string clean, MergedVocabulary vocabulary)
        => vocabulary.Terms.All(t => string.IsNullOrWhiteSpace(t.WriteAs)
            || !raw.Contains(t.WriteAs, StringComparison.Ordinal)
            || clean.Contains(t.WriteAs, StringComparison.Ordinal));

    private static List<string> ContentWords(string text) => [.. Words(text).Where(w => !Fillers.Contains(w))];

    private static List<string> Words(string text)
    {
        var words = new List<string>();
        var current = new StringBuilder();
        foreach (var rune in text.EnumerateRunes())
        {
            if (Rune.IsLetterOrDigit(rune) || (current.Length > 0 && IsMark(rune)))
            {
                current.Append(rune.ToString().ToLowerInvariant());
            }
            else if (rune.Value is '\'' or '’' && current.Length > 0)
            {
                continue; // don't -> dont, so a changed apostrophe is not a lost word
            }
            else if (current.Length > 0)
            {
                words.Add(current.ToString());
                current.Clear();
            }
        }
        if (current.Length > 0)
        {
            words.Add(current.ToString());
        }
        return words;
    }

    private static List<string> Bigrams(string text)
    {
        var letters = string.Concat(text.EnumerateRunes().Where(r => Rune.IsLetterOrDigit(r) || IsMark(r)).Select(r => r.ToString().ToLowerInvariant()));
        var runes = letters.EnumerateRunes().Select(r => r.ToString()).ToList();
        if (runes.Count == 1)
        {
            return [runes[0]];
        }
        return [.. Enumerable.Range(0, Math.Max(0, runes.Count - 1)).Select(i => runes[i] + runes[i + 1])];
    }

    private static bool IsMark(Rune rune) => Rune.GetUnicodeCategory(rune) is
        System.Globalization.UnicodeCategory.NonSpacingMark or System.Globalization.UnicodeCategory.SpacingCombiningMark
        or System.Globalization.UnicodeCategory.EnclosingMark;

    private static bool HasSpacelessScript(string text) => text.EnumerateRunes().Any(r => r.Value is
        (>= 0x0E00 and <= 0x0EFF) or (>= 0x1000 and <= 0x109F) or (>= 0x1780 and <= 0x17FF) or (>= 0x3040 and <= 0x30FF)
        or (>= 0x3400 and <= 0x4DBF) or (>= 0x4E00 and <= 0x9FFF) or (>= 0x20000 and <= 0x2A6DF));
}
