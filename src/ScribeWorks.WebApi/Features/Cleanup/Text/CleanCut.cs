using ScribeWorks.WebApi.Features.Cleanup.Data;

namespace ScribeWorks.WebApi.Features.Cleanup.Text;

// Cuts a segment's clean text where its raw text is cut, using the word diff's alignment. Pure.
public static class CleanCut
{
    public sealed record Part(string Text, IReadOnlyList<CleanSegmentFix> Fixes);

    // Null when there is no safe place: the cut falls inside a vocabulary fix or a reworded stretch, no word anchors it, or a half
    // would be empty. atChar is an offset into raw.
    public static (Part First, Part Second)? At(string raw, int atChar, string clean, IReadOnlyList<CleanSegmentFix> fixes)
    {
        var alignment = WordDiff.Align(raw, clean, CleanupFixSpans.From(fixes));
        var cut = CleanPosition(alignment, atChar, clean.Length);
        if (cut is not { } position)
        {
            return null;
        }

        var first = clean[..position].TrimEnd();
        var second = clean[position..].TrimStart();
        var shift = clean.Length - second.Length;
        if (first.Length == 0 || second.Length == 0 || fixes.Any(f => f.End > first.Length && f.Start < shift))
        {
            return null;
        }
        return (
            new Part(first, [.. fixes.Where(f => f.End <= first.Length)]),
            new Part(second, [.. fixes.Where(f => f.Start >= shift).Select(f => f with { Start = f.Start - shift, End = f.End - shift })]));
    }

    private static int? CleanPosition(WordAlignment a, int atChar, int cleanLength)
    {
        var matches = a.Matches;
        var nextAt = 0;
        while (nextAt < matches.Count && a.RawStarts[matches[nextAt].Raw] < atChar)
        {
            nextAt++;
        }
        // The raw words and clean items strictly between the matched word before the cut and the one after it.
        var rawFrom = nextAt > 0 ? matches[nextAt - 1].Raw + 1 : 0;
        var rawTo = nextAt < matches.Count ? matches[nextAt].Raw : a.RawStarts.Count;
        var itemFrom = nextAt > 0 ? matches[nextAt - 1].Item + 1 : 0;
        var itemTo = nextAt < matches.Count ? matches[nextAt].Item : a.ItemStarts.Count;
        var afterGap = nextAt < matches.Count ? a.ItemStarts[matches[nextAt].Item] : cleanLength;

        if (itemFrom == itemTo)
        {
            // Only raw words were dropped here (a filler): the clean text is the same wherever the cut is.
            return afterGap;
        }

        var before = Enumerable.Range(rawFrom, rawTo - rawFrom).Count(i => a.RawStarts[i] < atChar);
        var after = rawTo - rawFrom - before;
        if (before == 0 && after > 0)
        {
            return a.ItemStarts[itemFrom];
        }
        return after == 0 && before > 0 ? afterGap : null;
    }
}
