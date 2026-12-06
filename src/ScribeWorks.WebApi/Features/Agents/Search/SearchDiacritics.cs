using System.Globalization;
using System.Text;

namespace ScribeWorks.WebApi.Features.Agents.Search;

// Accent folding for Postgres transcript search queries, aligned with SQLite FTS5's remove_diacritics tokenizing.
public static class SearchDiacritics
{
    public static string Fold(string text)
    {
        var normalized = text.Normalize(NormalizationForm.FormD);
        var kept = normalized.Where(KeepBaseCharacter).ToArray();
        return new string(kept).Normalize(NormalizationForm.FormC);
    }

    private static bool KeepBaseCharacter(char character)
        => CharUnicodeInfo.GetUnicodeCategory(character) is not UnicodeCategory.NonSpacingMark and not UnicodeCategory.SpacingCombiningMark;
}