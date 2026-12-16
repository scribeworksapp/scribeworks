using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// What the seams that put corrections back or move them share: the order of a line's changes, where a change sits in the line as
// stored now, and finding whole words in a text.
internal static class CorrectionLine
{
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
    public static int Find(string text, string words) => All(text, words).DefaultIfEmpty(-1).First();

    // Every place where `words` stands in `text` as whole words, left to right.
    public static IEnumerable<int> All(string text, string words)
    {
        if (words.Length == 0)
        {
            yield break;
        }

        for (var at = text.IndexOf(words, StringComparison.Ordinal); at >= 0; at = text.IndexOf(words, at + 1, StringComparison.Ordinal))
        {
            if (!Touches(text, at - 1, words[0]) && !Touches(text, at + words.Length, words[^1]))
            {
                yield return at;
            }
        }
    }

    // True when the character next to a span runs on into it: both are letters or digits of a script that has word boundaries.
    private static bool Touches(string text, int at, char edge)
        => at >= 0 && at < text.Length && !IsSpaceless(edge) && char.IsLetterOrDigit(edge) && char.IsLetterOrDigit(text[at]);

    // The scripts written without spaces that the word diff cuts by character (the same ranges as WordDiff).
    private static bool IsSpaceless(char c) => c is
        (>= '\u0E00' and <= '\u0EFF') or (>= '\u1000' and <= '\u109F') or (>= '\u1780' and <= '\u17FF') or (>= '\u3040' and <= '\u30FF')
        or (>= '\u3400' and <= '\u4DBF') or (>= '\u4E00' and <= '\u9FFF');
}
