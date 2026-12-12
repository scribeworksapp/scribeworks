using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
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

    // The other direction: a line that gains this share of new content words, and at least 3 of them, is not the line that was
    // said (Polished may reword, so it has no limit). In Light and Verbatim a figure that was changed, dropped or invented also
    // fails the line, in every script; Polished may write "15" for "fifteen".
    public const double VERBATIM_MAX_ADDED = 0.1;
    public const double LIGHT_MAX_ADDED = 0.15;
    private const int MIN_ADDED_WORDS = 3;

    // The same check for text without spaces, on character pairs instead of words: at least 3 new pairs and more than 3% of
    // the clean line's pairs. Chosen from the saved outputs of the Thai transcript (both models, every round, 3 modes): in
    // Light and Verbatim every legitimate line added 0 to 2 pairs (a removed word that is not in the filler list leaves one
    // new pair where its neighbours meet), and the one real addition ("ตอนนี้" became "เรียกตอนนี้") added 3 of 71 (4%).
    // The data holds one addition and no Japanese or Chinese, so the limit is the smallest that separates what was seen; it
    // may be too tight for a long line from which the model removed many words. Pairs ignore spaces and punctuation. The last 4
    // pairs of the clean line are not counted: a polite particle added at the end (ค่ะ, ครับ, です) is the common harmless
    // addition, and an existing test keeps a line that gained one.
    private const double SPACELESS_MAX_ADDED = 0.03;
    private const int MIN_ADDED_PAIRS = 3;
    private const int TRAILING_PAIRS_EXEMPT = 4;

    public static double ThresholdFor(CleanupMode mode) => mode switch
    {
        CleanupMode.Verbatim => VERBATIM_THRESHOLD,
        CleanupMode.Light => LIGHT_THRESHOLD,
        _ => POLISHED_THRESHOLD,
    };

    public static bool Keep(string raw, string clean, CleanupMode mode)
    {
        var spaceless = HasSpacelessScript(raw) || HasSpacelessScript(clean);
        if (mode != CleanupMode.Polished && !Figures(raw).SetEquals(Figures(clean)))
        {
            return false;
        }
        if (spaceless ? PairsAddedTooMuch(raw, clean, mode) : AddedTooMuch(raw, clean, mode))
        {
            return false;
        }
        var rawUnits = spaceless ? Bigrams(Fillers.RemoveSpacelessPhrases(raw)) : ContentWords(raw);
        if (rawUnits.Count == 0)
        {
            return true;
        }
        var cleanUnits = (spaceless ? Bigrams(Fillers.RemoveSpacelessPhrases(clean)) : Words(clean)).ToHashSet(StringComparer.Ordinal);
        var kept = rawUnits.Count(cleanUnits.Contains);
        return (double)kept / rawUnits.Count >= ThresholdFor(mode);
    }

    // A listed term that stands in the raw text (after the vocabulary pass) must still stand in the clean text, and a term that
    // is not in the raw text must not appear in the clean one. Whole words only, as the vocabulary pass reads them.
    //  - raw has the term spelt as listed: clean must have it spelt as listed;
    //  - raw has it only in another case: clean must have it, in any case (the model did not invent or lose it);
    //  - raw does not have it: clean must not have it in any case.
    // A model that swaps a name for another, shortens one or invents one loses the line to the raw text even when most words survive.
    public static bool KeepsTerms(string raw, string clean, MergedVocabulary vocabulary)
        => vocabulary.Terms.Where(t => !string.IsNullOrWhiteSpace(t.WriteAs)).All(t =>
        {
            var pattern = WholeWordBoundary.Wrap(t.WriteAs, Regex.Escape(t.WriteAs), hyphenRule: true);
            if (Matches(raw, pattern, RegexOptions.None))
            {
                return Matches(clean, pattern, RegexOptions.None);
            }
            return Matches(raw, pattern, RegexOptions.IgnoreCase) == Matches(clean, pattern, RegexOptions.IgnoreCase);
        });

    private static bool Matches(string text, string pattern, RegexOptions options)
        => Regex.IsMatch(text, pattern, options | RegexOptions.CultureInvariant, TimeSpan.FromSeconds(2));

    private static bool AddedTooMuch(string raw, string clean, CleanupMode mode)
    {
        var limit = mode switch { CleanupMode.Verbatim => VERBATIM_MAX_ADDED, CleanupMode.Light => LIGHT_MAX_ADDED, _ => 1.0 };
        var rawWords = Words(raw).ToHashSet(StringComparer.Ordinal);
        var cleanWords = ContentWords(clean).Where(w => !w.Any(char.IsDigit)).ToList(); // figures are checked by Figures
        var added = cleanWords.Count(w => !rawWords.Contains(w));
        return added >= MIN_ADDED_WORDS && (double)added / cleanWords.Count > limit;
    }

    private static bool PairsAddedTooMuch(string raw, string clean, CleanupMode mode)
    {
        if (mode == CleanupMode.Polished)
        {
            return false;
        }
        var rawPairs = Bigrams(Fillers.RemoveSpacelessPhrases(raw)).ToHashSet(StringComparer.Ordinal);
        var cleanPairs = Bigrams(Fillers.RemoveSpacelessPhrases(clean));
        var added = cleanPairs.Take(Math.Max(0, cleanPairs.Count - TRAILING_PAIRS_EXEMPT)).Count(p => !rawPairs.Contains(p));
        return added >= MIN_ADDED_PAIRS && (double)added / cleanPairs.Count > SPACELESS_MAX_ADDED;
    }

    // The figures of a text as ASCII digit strings: any script's decimal digits count, "1,000" is 1000 and "99.5" stays 99.5,
    // and "5pm" and "5 pm" both give 5.
    private static HashSet<string> Figures(string text)
    {
        var figures = new HashSet<string>(StringComparer.Ordinal);
        var current = new StringBuilder();
        var runes = text.EnumerateRunes().ToList();
        for (var i = 0; i < runes.Count; i++)
        {
            if (IsDigit(runes[i]))
            {
                current.Append(CharUnicodeInfo.GetDecimalDigitValue(runes[i].ToString(), 0));
            }
            else if (current.Length > 0 && (runes[i].Value == ',' || runes[i].Value == '.') && i + 1 < runes.Count && IsDigit(runes[i + 1]))
            {
                if (runes[i].Value == '.')
                {
                    current.Append('.');
                }
            }
            else if (current.Length > 0)
            {
                figures.Add(current.ToString());
                current.Clear();
            }
        }
        if (current.Length > 0)
        {
            figures.Add(current.ToString());
        }
        return figures;
    }

    private static List<string> ContentWords(string text) => [.. Words(text).Where(w => !Fillers.Contains(w))];

    private static List<string> Words(string text)
    {
        var words = new List<string>();
        var current = new StringBuilder();
        var runes = text.EnumerateRunes().ToList();
        var lastWasDigit = false;
        for (var i = 0; i < runes.Count; i++)
        {
            var rune = runes[i];
            if (Rune.IsLetterOrDigit(rune) || (current.Length > 0 && IsMark(rune)))
            {
                // A figure and the letters next to it are separate words, so "5pm" and "5 pm" read the same.
                if (current.Length > 0 && !IsMark(rune) && IsDigit(rune) != lastWasDigit)
                {
                    words.Add(current.ToString());
                    current.Clear();
                }
                current.Append(Normal(rune));
                lastWasDigit = IsDigit(rune);
            }
            else if (rune.Value is '\'' or '’' && current.Length > 0)
            {
                continue; // don't -> dont, so a changed apostrophe is not a lost word
            }
            else if (rune.Value == ',' && current.Length > 0 && IsDigit(runes[i - 1]) && i + 1 < runes.Count && IsDigit(runes[i + 1]))
            {
                continue; // 1,000 -> 1000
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

    private static bool IsDigit(Rune rune) => Rune.GetUnicodeCategory(rune) == UnicodeCategory.DecimalDigitNumber;

    // Lower case, and any script's decimal digit as the ASCII one, so "88", "๘๘" and "８８" are the same figure.
    private static string Normal(Rune rune)
        => IsDigit(rune) ? CharUnicodeInfo.GetDecimalDigitValue(rune.ToString(), 0).ToString(CultureInfo.InvariantCulture) : rune.ToString().ToLowerInvariant();

    private static List<string> Bigrams(string text)
    {
        var letters = string.Concat(text.EnumerateRunes().Where(r => Rune.IsLetterOrDigit(r) || IsMark(r)).Select(Normal));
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
