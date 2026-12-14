using System.Text;
using ScribeWorks.WebApi.Features.Cleanup;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Text;

namespace ScribeWorks.WebApi.Features.Corrections;

// D19: a correction is made on the line a person sees, and the same words are found in the other line. Pure.
//
// The edited line is diffed word by word (character by character for scripts written without spaces), keeping case and
// punctuation. Each changed stretch is looked up in the other line through WordDiff.Align: both ends must sit on words the two
// lines share, or on a vocabulary fix and the raw words it replaced, otherwise nothing matches. A stretch that touches a fix
// takes the whole fix with it, and that fix is dropped.
public static class CleanMatch
{
    private readonly record struct Token(int Start, int End, string Text);

    // One word of a line, or the whole of a vocabulary fix (clean line) or of the raw words a fix replaced (raw line).
    private sealed class Element(int start, int end)
    {
        public int Start { get; } = start;
        public int End { get; } = end;
        public int? Partner { get; set; }
    }

    // A changed stretch: old[A..B) becomes new[C..D).
    private readonly record struct Region(int A, int B, int C, int D);

    // Text[Start..End) of a line becomes Text.
    private readonly record struct Edit(int Start, int End, string Text);

    private sealed record Mapping(List<(Edit Own, Edit Other)> Pairs);

    // Null means the other line's words could not be matched, so the whole line becomes the new text.
    public static CleanMatchResult? Apply(string raw, string? clean, IReadOnlyList<CleanSegmentFix> fixes, CorrectionView view, string oldText, string newText)
    {
        var editedIsClean = view == CorrectionView.Clean && clean is not null;
        var edited = editedIsClean ? clean! : raw;
        if (!string.Equals(edited, oldText, StringComparison.Ordinal) || string.Equals(oldText, newText, StringComparison.Ordinal))
        {
            return null;
        }
        var regions = Diff(oldText, newText);
        if (regions.Count == 0)
        {
            return null;
        }
        var editedSpan = new CorrectionSpan(regions[0].A, oldText[regions[0].A..regions[^1].B], newText[regions[0].C..regions[^1].D]);
        if (clean is null)
        {
            return new CleanMatchResult(newText, null, [], editedSpan, null);
        }

        var (rawEls, cleanEls) = Elements(raw, clean, fixes);
        var otherText = editedIsClean ? raw : clean;
        var mapping = Map(regions, oldText, newText, otherText, editedIsClean ? cleanEls : rawEls, editedIsClean ? rawEls : cleanEls);
        if (mapping is null)
        {
            return null;
        }
        var pairs = mapping.Pairs;
        var ownEdits = pairs.Select(p => p.Own).ToList();
        var otherEdits = pairs.Select(p => p.Other).ToList();
        var newOther = Replace(otherText, otherEdits);
        var delta = otherEdits.Sum(e => e.Text.Length - (e.End - e.Start));
        var first = otherEdits[0];
        var otherSpan = new CorrectionSpan(first.Start, otherText[first.Start..otherEdits[^1].End], newOther[first.Start..(otherEdits[^1].End + delta)]);

        return editedIsClean
            ? new CleanMatchResult(newOther, newText, DropAndShift(fixes, ownEdits), otherSpan, editedSpan)
            : new CleanMatchResult(newText, newOther, DropAndShift(fixes, otherEdits), editedSpan, otherSpan);
    }

    // A fix the edits touch is dropped; one after an edit moves by what the edits before it added or removed.
    private static List<CleanSegmentFix> DropAndShift(IReadOnlyList<CleanSegmentFix> fixes, List<Edit> cleanEdits)
    {
        var kept = new List<CleanSegmentFix>();
        foreach (var fix in fixes)
        {
            if (cleanEdits.Any(e => e.End > fix.Start && e.Start < fix.End))
            {
                continue;
            }
            var shift = cleanEdits.Where(e => e.End <= fix.Start).Sum(e => e.Text.Length - (e.End - e.Start));
            kept.Add(fix with { Start = fix.Start + shift, End = fix.End + shift });
        }
        return kept;
    }

    private static string Replace(string text, List<Edit> edits)
    {
        var result = new StringBuilder(text);
        foreach (var edit in edits.OrderByDescending(e => e.Start))
        {
            result.Remove(edit.Start, edit.End - edit.Start).Insert(edit.Start, edit.Text);
        }
        return result.ToString();
    }

    // Each change on the edited line, with the span it covers there and the span it covers in the other line.
    private static Mapping? Map(List<Region> regions, string oldText, string newText, string otherText, List<Element> own, List<Element> other)
    {
        var pairs = new List<(Edit, Edit)>();
        var lastEnd = -1;
        foreach (var region in Merge(regions, own))
        {
            var pair = MapOne(region, oldText, newText, otherText, own, other);
            if (pair is not { } found || found.Other.Start < lastEnd)
            {
                return null;
            }
            pairs.Add(found);
            lastEnd = found.Other.End;
        }
        return new Mapping(pairs);
    }

    // The elements a region touches: those it overlaps, or the one a pure insertion lands inside.
    private static (int Lo, int Hi)? Touched(Region r, List<Element> own)
    {
        var hits = Enumerable.Range(0, own.Count)
            .Where(i => r.B > r.A ? own[i].Start < r.B && own[i].End > r.A : own[i].Start < r.A && r.A < own[i].End)
            .ToList();
        return hits.Count == 0 ? null : (hits[0], hits[^1]);
    }

    // Two regions that touch the same element are one change.
    private static List<Region> Merge(List<Region> regions, List<Element> own)
    {
        var merged = new List<Region>();
        foreach (var region in regions)
        {
            if (merged.Count > 0 && Touched(merged[^1], own) is { } before && Touched(region, own) is { } after && after.Lo <= before.Hi)
            {
                merged[^1] = new Region(merged[^1].A, region.B, merged[^1].C, region.D);
            }
            else
            {
                merged.Add(region);
            }
        }
        return merged;
    }

    private static (Edit Own, Edit Other)? MapOne(Region r, string oldText, string newText, string otherText, List<Element> own, List<Element> other)
    {
        if (Touched(r, own) is { } touched)
        {
            return Replacement(r, touched, oldText, newText, otherText, own, other);
        }
        return r.B > r.A ? null : Insertion(r, newText, own, other);
    }

    private static (Edit Own, Edit Other)? Replacement(Region r, (int Lo, int Hi) touched, string oldText, string newText, string otherText, List<Element> own, List<Element> other)
    {
        if (own[touched.Lo].Partner is not { } first || own[touched.Hi].Partner is not { } last || first > last)
        {
            return null;
        }
        var extStart = Math.Min(r.A, own[touched.Lo].Start);
        var extEnd = Math.Max(r.B, own[touched.Hi].End);
        var left = oldText[extStart..r.A];
        var right = oldText[r.B..extEnd];
        var middle = newText[r.C..r.D];
        var text = left + middle + right;
        if (middle.Length == 0 && left.Length > 0 && right.Length > 0 && char.IsWhiteSpace(left[^1]) && char.IsWhiteSpace(right[0]))
        {
            text = left + right[1..];
        }
        var (start, end) = (other[first].Start, other[last].End);
        if (text.Length == 0)
        {
            (start, end) = ExtendWhitespace(otherText, start, end);
        }
        return (new Edit(extStart, extEnd, text), new Edit(start, end, text));
    }

    private static (Edit Own, Edit Other)? Insertion(Region r, string newText, List<Element> own, List<Element> other)
    {
        var prev = own.FindLastIndex(e => e.End <= r.A);
        var next = own.FindIndex(e => e.Start >= r.A);
        if (prev >= 0 && own[prev].Partner is null || next >= 0 && own[next].Partner is null)
        {
            return null;
        }
        var text = newText[r.C..r.D];
        int at;
        if (next >= 0)
        {
            at = other[own[next].Partner!.Value].Start;
        }
        else if (prev >= 0)
        {
            at = other[own[prev].Partner!.Value].End;
        }
        else
        {
            return null;
        }
        return (new Edit(r.A, r.A, text), new Edit(at, at, text));
    }

    // Removing words also removes the space after them (or, at the end of the line, the space before them).
    private static (int Start, int End) ExtendWhitespace(string text, int start, int end)
    {
        if (end < text.Length)
        {
            while (end < text.Length && char.IsWhiteSpace(text[end]))
            {
                end++;
            }
        }
        else
        {
            while (start > 0 && char.IsWhiteSpace(text[start - 1]))
            {
                start--;
            }
        }
        return (start, end);
    }

    // The changed stretches between two versions of a line, by exact token (case and punctuation count). Empty when the lines differ only in white space.
    private static List<Region> Diff(string oldText, string newText)
    {
        var byCharacter = Spaceless(oldText) || Spaceless(newText);
        var a = Tokens(oldText, byCharacter);
        var b = Tokens(newText, byCharacter);
        var lengths = new int[a.Count + 1, b.Count + 1];
        for (var i = a.Count - 1; i >= 0; i--)
        {
            for (var j = b.Count - 1; j >= 0; j--)
            {
                lengths[i, j] = a[i].Text == b[j].Text ? lengths[i + 1, j + 1] + 1 : Math.Max(lengths[i + 1, j], lengths[i, j + 1]);
            }
        }
        var regions = new List<Region>();
        int x = 0, y = 0, gapX = 0, gapY = 0;
        while (x < a.Count || y < b.Count)
        {
            if (x < a.Count && y < b.Count && a[x].Text == b[y].Text)
            {
                AddRegion(regions, oldText, newText, a, b, gapX, x, gapY, y);
                x++;
                y++;
                (gapX, gapY) = (x, y);
            }
            else if (y >= b.Count || x < a.Count && lengths[x + 1, y] >= lengths[x, y + 1])
            {
                x++;
            }
            else
            {
                y++;
            }
        }
        AddRegion(regions, oldText, newText, a, b, gapX, a.Count, gapY, b.Count);
        return regions;
    }

    private static void AddRegion(List<Region> regions, string oldText, string newText, List<Token> a, List<Token> b, int x0, int x1, int y0, int y1)
    {
        if (x0 == x1 && y0 == y1)
        {
            return;
        }
        var (oldStart, oldEnd) = Span(a, x0, x1);
        var (newStart, newEnd) = Span(b, y0, y1);
        if (x0 == x1)
        {
            (newStart, newEnd) = ExtendWhitespace(newText, newStart, newEnd);
        }
        else if (y0 == y1)
        {
            (oldStart, oldEnd) = ExtendWhitespace(oldText, oldStart, oldEnd);
        }
        regions.Add(new Region(oldStart, oldEnd, newStart, newEnd));
    }

    // Where tokens [from, to) sit in the text. Empty means the point between tokens; removed or added words take a neighbouring space.
    private static (int Start, int End) Span(List<Token> tokens, int from, int to)
    {
        if (to > from)
        {
            return (tokens[from].Start, tokens[to - 1].End);
        }
        int point;
        if (to < tokens.Count)
        {
            point = tokens[to].Start;
        }
        else
        {
            point = from > 0 ? tokens[from - 1].End : 0;
        }
        return (point, point);
    }

    // Words split on white space, or one token per letter (with the marks and punctuation after it) for spaceless scripts, as WordDiff does.
    private static List<Token> Tokens(string text, bool byCharacter)
    {
        var tokens = new List<Token>();
        if (!byCharacter)
        {
            var start = -1;
            for (var i = 0; i <= text.Length; i++)
            {
                var space = i == text.Length || char.IsWhiteSpace(text[i]);
                if (!space && start < 0)
                {
                    start = i;
                }
                else if (space && start >= 0)
                {
                    tokens.Add(new Token(start, i, text[start..i]));
                    start = -1;
                }
            }
            return tokens;
        }
        var index = 0;
        foreach (var rune in text.EnumerateRunes())
        {
            var end = index + rune.Utf16SequenceLength;
            if (!Rune.IsWhiteSpace(rune))
            {
                var attaches = IsMark(rune) || !Rune.IsLetterOrDigit(rune);
                if (tokens.Count > 0 && attaches)
                {
                    var last = tokens[^1];
                    tokens[^1] = new Token(last.Start, end, last.Text + rune);
                }
                else if (Rune.IsLetterOrDigit(rune) || IsMark(rune))
                {
                    tokens.Add(new Token(index, end, rune.ToString()));
                }
            }
            index = end;
        }
        return tokens;
    }

    // The two lines as elements, with each raw word that WordDiff.Align matched joined to its clean word, and each fix joined to
    // the raw words it replaced. A fix whose raw words cannot be found keeps no partner.
    private static (List<Element> Raw, List<Element> Clean) Elements(string raw, string clean, IReadOnlyList<CleanSegmentFix> fixes)
    {
        var alignment = WordDiff.Align(raw, clean, CleanupFixSpans.From(fixes));
        var byCharacter = Spaceless(raw) || Spaceless(clean);
        var rawTokens = Tokens(raw, byCharacter).ToDictionary(t => t.Start);
        var cleanTokens = Tokens(clean, byCharacter);
        var cleanByStart = cleanTokens.ToDictionary(t => t.Start);

        var rawUnits = alignment.RawStarts.Select(s => rawTokens[s]).ToList();
        var items = alignment.ItemStarts.Select(s => Item(cleanByStart[s], cleanTokens, fixes)).ToList();
        var group = new Dictionary<int, (int From, int To)>();
        var used = 0;
        for (var j = 0; j < items.Count; j++)
        {
            if (items[j].Fix is null)
            {
                continue;
            }
            var before = alignment.Matches.LastOrDefault(m => m.Item < j, (Raw: -1, Item: -1)).Raw;
            var after = alignment.Matches.FirstOrDefault(m => m.Item > j, (Raw: rawUnits.Count, Item: -1)).Raw;
            var found = Find(rawUnits, Math.Max(before + 1, used), after, Tokens(items[j].Fix!.HeardAs, byCharacter));
            if (found is { } span)
            {
                group[j] = span;
                used = span.To;
            }
        }

        var rawEls = new List<Element>();
        var rawElementOf = new int[rawUnits.Count];
        for (var i = 0; i < rawUnits.Count; i++)
        {
            var grouped = group.Values.Cast<(int From, int To)?>().FirstOrDefault(g => g!.Value.From <= i && i < g.Value.To);
            if (grouped is { } g && g.From < i)
            {
                rawElementOf[i] = rawEls.Count - 1;
                continue;
            }
            var end = grouped is { } gg ? rawUnits[gg.To - 1].End : rawUnits[i].End;
            rawElementOf[i] = rawEls.Count;
            rawEls.Add(new Element(rawUnits[i].Start, end));
        }

        var cleanEls = items.Select(i => new Element(i.Start, i.End)).ToList();
        foreach (var (rawIndex, itemIndex) in alignment.Matches)
        {
            Join(rawEls[rawElementOf[rawIndex]], cleanEls[itemIndex], rawEls, cleanEls);
        }
        foreach (var (itemIndex, span) in group)
        {
            Join(rawEls[rawElementOf[span.From]], cleanEls[itemIndex], rawEls, cleanEls);
        }
        return (rawEls, cleanEls);
    }

    private static void Join(Element raw, Element clean, List<Element> rawEls, List<Element> cleanEls)
    {
        raw.Partner = cleanEls.IndexOf(clean);
        clean.Partner = rawEls.IndexOf(raw);
    }

    private sealed record CleanItem(int Start, int End, CleanSegmentFix? Fix);

    // A clean word, or all the words of the fix it sits in.
    private static CleanItem Item(Token token, List<Token> tokens, IReadOnlyList<CleanSegmentFix> fixes)
    {
        var fix = fixes.FirstOrDefault(f => token.Start < f.End && f.Start < token.End);
        return fix is null
            ? new CleanItem(token.Start, token.End, null)
            : new CleanItem(token.Start, tokens.Where(t => t.Start < fix.End && fix.Start < t.End).Max(t => t.End), fix);
    }

    // The first run of raw words, in [from, to), that spell the words a fix replaced.
    private static (int From, int To)? Find(List<Token> rawUnits, int from, int to, List<Token> heardAs)
    {
        var keys = heardAs.Select(t => Key(t.Text)).Where(k => k.Length > 0).ToList();
        if (keys.Count == 0)
        {
            return null;
        }
        for (var start = from; start + keys.Count <= to; start++)
        {
            if (Enumerable.Range(0, keys.Count).All(k => Key(rawUnits[start + k].Text) == keys[k]))
            {
                return (start, start + keys.Count);
            }
        }
        return null;
    }

    private static string Key(string word)
    {
        var key = new StringBuilder();
        foreach (var rune in word.EnumerateRunes().Where(r => Rune.IsLetterOrDigit(r) || IsMark(r)))
        {
            key.Append(rune.ToString().ToLowerInvariant());
        }
        return key.ToString();
    }

    private static bool IsMark(Rune rune) => Rune.GetUnicodeCategory(rune) is
        System.Globalization.UnicodeCategory.NonSpacingMark or System.Globalization.UnicodeCategory.SpacingCombiningMark or System.Globalization.UnicodeCategory.EnclosingMark;

    private static bool Spaceless(string text) => text.EnumerateRunes().Any(r => r.Value is
        (>= 0x0E00 and <= 0x0EFF) or (>= 0x1000 and <= 0x109F) or (>= 0x1780 and <= 0x17FF) or (>= 0x3040 and <= 0x30FF)
        or (>= 0x3400 and <= 0x4DBF) or (>= 0x4E00 and <= 0x9FFF) or (>= 0x20000 and <= 0x2A6DF));
}
