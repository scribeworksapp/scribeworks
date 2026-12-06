using System.Globalization;
using System.Text;

namespace ScribeWorks.WebApi.Features.Agents.Search;

// Turns a person's words into a safe FTS5 match expression. Only letters and digits survive, so no operator, column filter,
// prefix star or quote reaches FTS5; each word is quoted and the words are ANDed. Null when nothing searchable is left.
public static class Fts5Query
{
    public const int MAX_TERMS = 12;

    public static IReadOnlyList<string> Terms(string query)
    {
        var terms = new List<string>();
        var current = new StringBuilder();
        foreach (var character in query)
        {
            if (char.IsLetterOrDigit(character) || IsMark(character))
            {
                current.Append(character);
                continue;
            }
            Flush(terms, current);
        }
        Flush(terms, current);
        return terms.Take(MAX_TERMS).ToList();
    }

    public static string? Match(string query)
    {
        var terms = Terms(query);
        return terms.Count == 0 ? null : string.Join(' ', terms.Select(term => $"\"{term}\""));
    }

    // Thai and other scripts put vowels and tones in combining marks, which FTS5's tokenizer keeps inside a word.
    private static bool IsMark(char character)
        => char.GetUnicodeCategory(character) is UnicodeCategory.NonSpacingMark or UnicodeCategory.SpacingCombiningMark;

    private static void Flush(List<string> terms, StringBuilder current)
    {
        if (current.Length == 0)
        {
            return;
        }
        terms.Add(current.ToString());
        current.Clear();
    }
}
