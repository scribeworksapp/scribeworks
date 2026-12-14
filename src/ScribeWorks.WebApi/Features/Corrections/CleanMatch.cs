using System.Text;
using ScribeWorks.WebApi.Features.Cleanup;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Text;

namespace ScribeWorks.WebApi.Features.Corrections;

// D19: a correction is made on the line a person sees, and the same words are found in the other line. Pure.
//
// The edited line is diffed word by word (character by character for scripts written without spaces), keeping case and
// punctuation. Each change is widened to words the two lines share (found with WordDiff.Align, or a vocabulary fix and the raw
// words it replaced): the text between those anchors in the edited line becomes the text between their partners in the other
// line. When the other line has nothing between the anchors (clean-up removed or added those words) or the change is only
// punctuation, only the edited line changes. A change that touches a fix takes the whole fix with it, and that fix is dropped.
public static class CleanMatch
{
    private readonly record struct Token(int Start, int End, string Text);

    // One word of a line, or the whole of a vocabulary fix (clean line) or of the raw words a fix replaced (raw line).
    private sealed class Element(int start, int end)
    {
        public int Start { get; } = start;
        public int End { get; } = end;
        public int? Partner { get; set; }

        public bool IsFix { get; init; }
    }

    // A changed stretch: old[A..B) becomes new[C..D).
    private readonly record struct Region(int A, int B, int C, int D);

    // Text[Start..End) of a line becomes Text.
    private readonly record struct Edit(int Start, int End, string Text);

    // One or more regions that share anchors: the edited line's old text [OwnStart..OwnEnd) and the other line's [OtherStart..OtherEnd).
    private sealed record Group(Region First, Region Last, int OwnStart, int OwnEnd, int OtherStart, int OtherEnd, bool PunctuationOnly);

    private sealed record Mapping(List<(Edit Own, Edit Other, bool OtherChanges)> Pairs);

    // The two lines after the correction. Null means the words could not be matched (the anchors cross, or a fix's raw words are
    // missing), so the whole line becomes the new text. Throws when newText is empty, whitespace-only or no change, or oldText is
    // not the edited line: the caller handles removing a line and a no-op save before it calls this.
    public static CleanMatchResult? Apply(string raw, string? clean, IReadOnlyList<CleanSegmentFix> fixes, CorrectionView view, string oldText, string newText)
    {
        var editedIsClean = view == CorrectionView.Clean && clean is not null;
        var edited = editedIsClean ? clean! : raw;
        if (!string.Equals(edited, oldText, StringComparison.Ordinal))
        {
            throw new ArgumentException("oldText is not the line that was edited.", nameof(oldText));
        }
        if (string.IsNullOrWhiteSpace(newText))
        {
            throw new ArgumentException("newText is empty; removing a line is not a match.", nameof(newText));
        }
        var regions = Diff(oldText, newText);
        if (regions.Count == 0)
        {
            throw new ArgumentException("newText changes no word.", nameof(newText));
        }
        var editedSpan = new CorrectionSpan(regions[0].A, oldText[regions[0].A..regions[^1].B], newText[regions[0].C..regions[^1].D]);
        if (clean is null)
        {
            return new CleanMatchResult(newText, null, [], editedSpan, null);
        }

        var (rawEls, cleanEls) = Elements(raw, clean, fixes);
        var otherText = editedIsClean ? raw : clean;
        var mapping = Map(regions, oldText, newText, otherText, editedIsClean ? cleanEls : rawEls, editedIsClean ? rawEls : cleanEls, editedIsClean);
        if (mapping is null)
        {
            return null;
        }
        var pairs = mapping.Pairs;
        var ownEdits = pairs.Select(p => p.Own).ToList();
        var otherEdits = pairs.Where(p => p.OtherChanges).Select(p => p.Other).ToList();
        var newOther = Replace(otherText, otherEdits);
        var otherSpan = OtherSpan(otherText, newOther, otherEdits, pairs[0].Other.Start);

        return editedIsClean
            ? new CleanMatchResult(newOther, newText, DropAndShift(fixes, ownEdits), otherSpan, editedSpan)
            : new CleanMatchResult(newText, newOther, DropAndShift(fixes, otherEdits), editedSpan, otherSpan);
    }

    // The span the other line changed; an empty span at the anchor when it did not change.
    private static CorrectionSpan OtherSpan(string otherText, string newOther, List<Edit> edits, int anchor)
    {
        if (edits.Count == 0)
        {
            return new CorrectionSpan(anchor, string.Empty, string.Empty);
        }
        var delta = edits.Sum(e => e.Text.Length - (e.End - e.Start));
        var first = edits[0].Start;
        var last = edits[^1].End;
        return new CorrectionSpan(first, otherText[first..last], newOther[first..(last + delta)]);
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

    private static Mapping? Map(List<Region> regions, string oldText, string newText, string otherText, List<Element> own, List<Element> other, bool editedIsClean)
    {
        var groups = new List<Group>();
        foreach (var region in regions)
        {
            if (Bounds(region, oldText, newText, otherText, own, other) is not { } group)
            {
                return null;
            }
            if (groups.Count > 0 && group.OwnStart <= groups[^1].OwnEnd)
            {
                var last = groups[^1];
                groups[^1] = last with { Last = region, OwnEnd = Math.Max(last.OwnEnd, group.OwnEnd), OtherEnd = Math.Max(last.OtherEnd, group.OtherEnd), PunctuationOnly = false };
            }
            else
            {
                groups.Add(group);
            }
        }

        var pairs = new List<(Edit, Edit, bool)>();
        var previousEnd = 0;
        foreach (var group in groups)
        {
            if (group.OtherStart < previousEnd || group.OtherStart > group.OtherEnd)
            {
                return null;
            }
            previousEnd = group.OtherEnd;
            pairs.Add(Pair(group, oldText, newText, otherText, editedIsClean));
        }
        return new Mapping(pairs);
    }

    private static (Edit Own, Edit Other, bool OtherChanges) Pair(Group g, string oldText, string newText, string otherText, bool editedIsClean)
    {
        if (g.PunctuationOnly)
        {
            return (new Edit(g.OwnStart, g.OwnEnd, newText[g.First.C..g.First.D]), new Edit(g.OtherStart, g.OtherStart, string.Empty), false);
        }
        var newGap = newText[(g.OwnStart + g.First.C - g.First.A)..(g.OwnEnd + g.Last.D - g.Last.B)];
        var own = new Edit(g.OwnStart, g.OwnEnd, newGap);
        var oldGap = oldText[g.OwnStart..g.OwnEnd];
        var otherGap = otherText[g.OtherStart..g.OtherEnd];
        var noChange = (own, new Edit(g.OtherStart, g.OtherStart, string.Empty), false);
        if (string.IsNullOrWhiteSpace(otherGap) && !string.IsNullOrWhiteSpace(oldGap))
        {
            return noChange;
        }
        if (g.First == g.Last && g.First.A == g.First.B && string.IsNullOrWhiteSpace(oldGap))
        {
            // A pure insertion goes in at an anchor and leaves the other line's words (fillers) where they are.
            var at = g.OwnEnd < oldText.Length ? g.OtherEnd : g.OtherStart;
            return (own, new Edit(at, at, newText[g.First.C..g.First.D]), true);
        }
        var text = Carry(oldGap, newGap, otherGap, editedIsClean, oldText, g.OwnStart);
        if (text == otherGap)
        {
            return noChange;
        }
        var (start, end) = text.Length == 0 ? ExtendWhitespace(otherText, g.OtherStart, g.OtherEnd) : (g.OtherStart, g.OtherEnd);
        return (own, new Edit(start, end, text), true);
    }

    // The anchors of one region: the shared words just outside it, in the edited line and in the other. Null when it touches a
    // vocabulary fix whose raw words were not found.
    private static Group? Bounds(Region r, string oldText, string newText, string otherText, List<Element> own, List<Element> other)
    {
        var touched = Enumerable.Range(0, own.Count)
            .Where(i => r.B > r.A ? own[i].Start < r.B && own[i].End > r.A : own[i].Start < r.A && r.A < own[i].End)
            .ToList();
        if (touched.Count == 0 && !HasLetters(oldText[r.A..r.B]) && !HasLetters(newText[r.C..r.D]))
        {
            var left = own.FindLastIndex(e => e.End <= r.A && e.Partner is not null);
            var at = left >= 0 ? other[own[left].Partner!.Value].End : 0;
            return new Group(r, r, r.A, r.B, at, at, true);
        }

        int lo = touched.Count > 0 ? touched[0] : own.FindLastIndex(e => e.End <= r.A) + 1;
        int hi = touched.Count > 0 ? touched[^1] : lo - 1;
        if (touched.Any(i => own[i].Partner is null && own[i].IsFix))
        {
            return null;
        }

        int ownStart = 0, otherStart = 0;
        if (touched.Count > 0 && own[lo].Partner is { } p)
        {
            (ownStart, otherStart) = (own[lo].Start, other[p].Start);
        }
        else if (lo > 0 && own.FindLastIndex(lo - 1, e => e.Partner is not null) is var l and >= 0)
        {
            (ownStart, otherStart) = (own[l].End, other[own[l].Partner!.Value].End);
        }

        int ownEnd = oldText.Length, otherEnd = otherText.Length;
        if (touched.Count > 0 && own[hi].Partner is { } q)
        {
            (ownEnd, otherEnd) = (own[hi].End, other[q].End);
        }
        else if (hi + 1 < own.Count && own.FindIndex(hi + 1, e => e.Partner is not null) is var n and >= 0)
        {
            (ownEnd, otherEnd) = (own[n].Start, other[own[n].Partner!.Value].Start);
        }
        return new Group(r, r, Math.Min(ownStart, r.A), Math.Max(ownEnd, r.B), otherStart, otherEnd, false);
    }

    private static bool HasLetters(string text) => text.EnumerateRunes().Any(r => Rune.IsLetterOrDigit(r) || IsMark(r));

    // The words of the other line for the new gap: when the old, new and other gaps have the same number of words, each word keeps
    // its own punctuation and a changed word's case follows CarryWord; otherwise the new gap is used as typed.
    private static string Carry(string oldGap, string newGap, string otherGap, bool editedIsClean, string oldText, int gapStart)
    {
        var byCharacter = Spaceless(oldGap) || Spaceless(newGap) || Spaceless(otherGap);
        var o = Tokens(oldGap, byCharacter);
        var n = Tokens(newGap, byCharacter);
        var t = Tokens(otherGap, byCharacter);
        if (o.Count == 0 || o.Count != n.Count || o.Count != t.Count)
        {
            return newGap;
        }
        var result = new StringBuilder();
        var position = 0;
        for (var i = 0; i < t.Count; i++)
        {
            var startsSentence = editedIsClean && StartsSentence(oldText, gapStart + o[i].Start);
            result.Append(otherGap, position, t[i].Start - position).Append(CarryWord(o[i].Text, n[i].Text, t[i].Text, editedIsClean, startsSentence));
            position = t[i].End;
        }
        return result.Append(otherGap, position, otherGap.Length - position).ToString();
    }

    // The line start, or the first word after . ? or !
    private static bool StartsSentence(string line, int index)
    {
        var before = index - 1;
        while (before >= 0 && char.IsWhiteSpace(line[before]))
        {
            before--;
        }
        return before < 0 || line[before] is '.' or '?' or '!';
    }

    // One word of the edited line (was, now) carried to the other line's word. Only punctuation changed: the other word stays.
    // Only case changed: the new case goes across, with the other word's punctuation. The letters changed: a Clean edit goes to Raw
    // as typed (but keeps the raw word's case at the start of a sentence); a Raw edit goes to Clean with the clean word's first-letter
    // case (unless the person changed that case); the other word's own punctuation stays either way.
    private static string CarryWord(string was, string now, string other, bool editedIsClean, bool startsSentence)
    {
        if (was == now)
        {
            return other;
        }
        var (wasCore, _, _) = Core(was);
        var (nowCore, _, _) = Core(now);
        if (string.Equals(wasCore, nowCore, StringComparison.Ordinal))
        {
            return other;
        }
        var (otherCore, prefix, suffix) = Core(other);
        if (nowCore.Length == 0 || otherCore.Length == 0)
        {
            return now;
        }
        if (string.Equals(wasCore, nowCore, StringComparison.OrdinalIgnoreCase))
        {
            return prefix + nowCore + suffix;
        }
        var keepOtherCase = startsSentence;
        if (!editedIsClean)
        {
            keepOtherCase = wasCore.Length == 0 || char.IsUpper(wasCore[0]) == char.IsUpper(nowCore[0]);
        }
        var first = nowCore[0];
        if (keepOtherCase)
        {
            first = char.IsUpper(otherCore[0]) ? char.ToUpperInvariant(first) : char.ToLowerInvariant(first);
        }
        return prefix + first + nowCore[1..] + suffix;
    }

    // A word without the punctuation around it.
    private static (string Core, string Prefix, string Suffix) Core(string word)
    {
        var runes = word.EnumerateRunes().ToList();
        var from = runes.FindIndex(r => Rune.IsLetterOrDigit(r) || IsMark(r));
        var to = runes.FindLastIndex(r => Rune.IsLetterOrDigit(r) || IsMark(r));
        if (from < 0)
        {
            return (string.Empty, word, string.Empty);
        }
        string Join(IEnumerable<Rune> part) => string.Concat(part.Select(r => r.ToString()));
        return (Join(runes.Skip(from).Take(to - from + 1)), Join(runes.Take(from)), Join(runes.Skip(to + 1)));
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

        var cleanEls = items.Select(i => new Element(i.Start, i.End) { IsFix = i.Fix is not null }).ToList();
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
