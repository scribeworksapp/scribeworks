using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// What the seams that put corrections back or move them share: the order of a line's changes, where a change sits in the line as
// stored now, and finding whole words in a text.
internal static class CorrectionLine
{
    // The first character of a script written without spaces (Thai and everything after it in Unicode that the word diff cuts by
    // character): words in these scripts have no boundaries to respect.
    private const char FIRST_SPACELESS = '฀';

    // The changes that still shape the line, in the order they were saved: oldest first. A undo row comes after its target when the clock
    // did not move between them.
    public static IReadOnlyList<TranscriptCorrection> Ordered(IEnumerable<TranscriptCorrection> rows)
        => [.. rows
            .Where(r => r.State is CorrectionState.Applied or CorrectionState.Undone)
            .OrderBy(r => r.At)
            .ThenBy(r => r.Kind == CorrectionKind.Undo ? 1 : 0)
            .ThenBy(r => r.Id)];

    // Where the words a change put in sit in the line as stored now, found by moving them past every newer change. Null when a newer
    // change overwrote part of them.
    public static int? CurrentStart(IReadOnlyList<TranscriptCorrection> oldestFirst, int index)
    {
        var row = oldestFirst[index];
        var start = row.CharStart;
        var length = row.RawAfter.Length;
        foreach (var newer in oldestFirst.Skip(index + 1))
        {
            var from = newer.CharStart;
            var to = from + newer.RawBefore.Length;
            if (to <= start)
            {
                start += newer.RawAfter.Length - newer.RawBefore.Length;
            }
            else if (from < start + length)
            {
                return null;
            }
        }

        return start;
    }

    // The first place where `words` stands in `text` as whole words, or -1.
    public static int Find(string text, string words)
    {
        if (words.Length == 0)
        {
            return -1;
        }

        for (var at = text.IndexOf(words, StringComparison.Ordinal); at >= 0; at = text.IndexOf(words, at + 1, StringComparison.Ordinal))
        {
            if (!Touches(text, at - 1, words[0]) && !Touches(text, at + words.Length, words[^1]))
            {
                return at;
            }
        }

        return -1;
    }

    // True when the character next to a span runs on into it: both are letters or digits of a script that has word boundaries.
    private static bool Touches(string text, int at, char edge)
        => at >= 0 && at < text.Length && edge < FIRST_SPACELESS && char.IsLetterOrDigit(edge) && char.IsLetterOrDigit(text[at]);
}
