using System.Text;

namespace ScribeWorks.WebApi.Features.Vocabulary;

// The one boundary rule for a heard-as form, shared by VocabularyPass, AffectedRecordings and CleanupBanners.Occurrences.
// At an edge where the form's own character is in a script written without spaces (Thai, Lao, Burmese, Khmer, Japanese,
// Chinese), a neighbouring letter never blocks, because words there run into each other. At any other edge a neighbouring
// letter, digit or underscore blocks unless it is in such a script. A combining mark right after the form always blocks:
// it belongs to the form's last character. The ranges are the ones in WordDiff and MeaningGuard (HasSpacelessScript).
public static class WholeWordBoundary
{
    // The ranges inside the Basic Multilingual Plane, as the body of a regex character class.
    private const string SpacelessClass =
        @"฀-໿က-႟ក-៿぀-ヿ㐀-䶿一-鿿";

    // The last range, U+20000 to U+2A6DF, is surrogate pairs in a .NET regex. A letter in it never blocks a match either
    // way, because \p{L} does not match half of a pair, so only the form's own edge needs the check (IsSpaceless).
    public static bool IsSpaceless(Rune rune) => rune.Value is
        (>= 0x0E00 and <= 0x0EFF) or (>= 0x1000 and <= 0x109F) or (>= 0x1780 and <= 0x17FF) or (>= 0x3040 and <= 0x30FF)
        or (>= 0x3400 and <= 0x4DBF) or (>= 0x4E00 and <= 0x9FFF) or (>= 0x20000 and <= 0x2A6DF);

    // Wraps one form's regex pattern (already escaped, with its own space handling) in lookarounds for its edges.
    // hyphenRule: also stop a letter-hyphen-letter or letter-apostrophe-letter join (Occurrences has none, on purpose).
    public static string Wrap(string form, string pattern, bool hyphenRule)
    {
        var runes = form.EnumerateRunes().ToList();
        var before = runes.Count > 0 && IsSpaceless(runes[0]) ? "" : Before(hyphenRule);
        var after = runes.Count > 0 && IsSpaceless(runes[^1]) ? "" : After(hyphenRule);
        return $@"(?:{before}(?:{pattern}){after}(?!\p{{M}}))";
    }

    private static string Before(bool hyphenRule) =>
        $@"(?<![\p{{L}}\p{{N}}\x5F-[{SpacelessClass}]])" + (hyphenRule ? $@"(?<![\p{{L}}\p{{N}}-[{SpacelessClass}]][-'’])" : "");

    private static string After(bool hyphenRule) =>
        $@"(?![\p{{L}}\p{{N}}\x5F-[{SpacelessClass}]])" + (hyphenRule ? $@"(?![-'’][\p{{L}}\p{{N}}-[{SpacelessClass}]])" : "");
}
