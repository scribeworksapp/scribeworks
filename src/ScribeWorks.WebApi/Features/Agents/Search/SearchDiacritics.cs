using System.Globalization;
using System.Text;

namespace ScribeWorks.WebApi.Features.Agents.Search;

// Folds transcript tokens the way SQLite FTS5 unicode61 remove_diacritics=2 does for Latin, plus ø/ß/İ mappings outside U+0300-U+036F.
public static class SearchDiacritics
{
    private const char CombiningStart = '\u0300';
    private const char CombiningEnd = '\u036f';

    public static string Fold(string text)
    {
        var normalized = text.Normalize(NormalizationForm.FormD);
        var folded = new StringBuilder(normalized.Length);
        foreach (var character in normalized)
        {
            if (character is >= CombiningStart and <= CombiningEnd)
            {
                continue;
            }

            folded.Append(character);
        }

        var result = folded.ToString().Normalize(NormalizationForm.FormC);
        result = result.Replace("ø", "o", StringComparison.Ordinal).Replace("Ø", "o", StringComparison.Ordinal);
        result = result.Replace("ß", "ss", StringComparison.Ordinal);
        return result.Replace("İ", "i", StringComparison.Ordinal).Replace("ı", "i", StringComparison.Ordinal);
    }

    // SQLite MATCH and Postgres titles use ASCII-only case folding; Latin transcript tokens match the same way.
    public static string AsciiDowncase(string text)
    {
        if (text.Length == 0)
        {
            return text;
        }

        var chars = text.ToCharArray();
        for (var i = 0; i < chars.Length; i++)
        {
            if (chars[i] is >= 'A' and <= 'Z')
            {
                chars[i] = (char)(chars[i] + ('a' - 'A'));
            }
        }

        return new string(chars);
    }
}