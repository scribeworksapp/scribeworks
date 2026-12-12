using System.Globalization;
using System.Text;

namespace ScribeWorks.WebApi.Features.Cleanup.Text;

// The Changes view's word diff between a segment's raw and clean text. Pure: no clock, no database.
//
// Words compare by their lower-cased letters and digits, so a change of case or punctuation marks nothing, and the output
// keeps the clean text's spelling. Text written without spaces (Thai, Lao, Khmer, Burmese, kana, Han) is diffed by
// character instead of by word; punctuation there is attached to the character before it. A clean word that sits inside a
// fix span is one Vocab token per span, and the raw words that fix replaced (its HeardAs) are not also shown as removed.
public static class WordDiff
{
    private readonly record struct Unit(string Text, string Key, int Start, int End);

    // One clean-text item: a single word (Fix is null), or all the words of one fix span.
    private sealed record Item(Unit? Unit, FixSpan? Fix, string Text, int Start);

    public static IReadOnlyList<DiffToken> Diff(string raw, string clean, IReadOnlyList<FixSpan> fixes)
    {
        var byCharacter = HasSpacelessScript(raw) || HasSpacelessScript(clean);
        var rawUnits = Split(raw, byCharacter);
        var items = ToItems(clean, Split(clean, byCharacter), fixes);
        var matches = Match(rawUnits, items);

        var tokens = new List<DiffToken>();
        int r = 0, c = 0;
        foreach (var (rawIndex, itemIndex) in matches.Append((rawUnits.Count, items.Count)))
        {
            AddGap(tokens, rawUnits.GetRange(r, rawIndex - r), items.GetRange(c, itemIndex - c), byCharacter);
            if (rawIndex < rawUnits.Count)
            {
                tokens.Add(new DiffToken(items[itemIndex].Text, DiffKind.Same));
            }
            r = rawIndex + 1;
            c = itemIndex + 1;
        }
        return tokens;
    }

    // The same alignment Diff uses, as character positions: where each raw word and each clean item starts, and which pairs matched.
    public static WordAlignment Align(string raw, string clean, IReadOnlyList<FixSpan> fixes)
    {
        var byCharacter = HasSpacelessScript(raw) || HasSpacelessScript(clean);
        var rawUnits = Split(raw, byCharacter);
        var items = ToItems(clean, Split(clean, byCharacter), fixes);
        return new WordAlignment(
            [.. rawUnits.Select(u => u.Start)],
            [.. items.Select(i => i.Start)],
            Match(rawUnits, items));
    }

    // Removed words (every Removed token) and rewrites (a run of Removed tokens followed by an Added token counts once).
    public static (int RemovedWords, int Rewrites) Count(IEnumerable<DiffToken> tokens)
    {
        int removed = 0, rewrites = 0;
        var inRemovedRun = false;
        foreach (var kind in tokens.Select(t => t.Kind))
        {
            if (kind == DiffKind.Removed)
            {
                removed++;
                inRemovedRun = true;
                continue;
            }
            if (inRemovedRun && kind == DiffKind.Added)
            {
                rewrites++;
            }
            inRemovedRun = false;
        }
        return (removed, rewrites);
    }

    // Longest common subsequence of raw units and clean items, as (raw index, item index) pairs. A Vocab item never matches.
    private static List<(int Raw, int Item)> Match(List<Unit> raw, List<Item> items)
    {
        int n = raw.Count, m = items.Count;
        var lengths = new int[n + 1, m + 1];
        for (var i = n - 1; i >= 0; i--)
        {
            for (var j = m - 1; j >= 0; j--)
            {
                lengths[i, j] = Equal(raw[i], items[j])
                    ? lengths[i + 1, j + 1] + 1
                    : Math.Max(lengths[i + 1, j], lengths[i, j + 1]);
            }
        }
        var pairs = new List<(int, int)>();
        int a = 0, b = 0;
        while (a < n && b < m)
        {
            if (Equal(raw[a], items[b]))
            {
                pairs.Add((a++, b++));
            }
            else if (lengths[a + 1, b] >= lengths[a, b + 1])
            {
                a++;
            }
            else
            {
                b++;
            }
        }
        return pairs;
    }

    private static bool Equal(Unit raw, Item item) => item.Unit is { } unit && unit.Key == raw.Key;

    // Between two matched words: raw words nobody kept (minus those a fix replaced), then what the clean text has there.
    private static void AddGap(List<DiffToken> tokens, List<Unit> raw, List<Item> items, bool byCharacter)
    {
        var replaced = new bool[raw.Count];
        foreach (var item in items.Where(i => i.Fix is not null))
        {
            MarkReplaced(raw, replaced, Split(item.Fix!.HeardAs, byCharacter));
        }
        for (var i = 0; i < raw.Count; i++)
        {
            if (!replaced[i])
            {
                tokens.Add(new DiffToken(raw[i].Text, DiffKind.Removed));
            }
        }
        foreach (var item in items)
        {
            tokens.Add(item.Fix is null
                ? new DiffToken(item.Text, DiffKind.Added)
                : new DiffToken(item.Text, DiffKind.Vocab, item.Fix.HeardAs));
        }
    }

    private static void MarkReplaced(List<Unit> raw, bool[] replaced, List<Unit> heardAs)
    {
        if (heardAs.Count == 0)
        {
            return;
        }
        for (var start = 0; start + heardAs.Count <= raw.Count; start++)
        {
            var found = true;
            for (var k = 0; k < heardAs.Count && found; k++)
            {
                found = !replaced[start + k] && raw[start + k].Key == heardAs[k].Key;
            }
            if (found)
            {
                Array.Fill(replaced, true, start, heardAs.Count);
                return;
            }
        }
    }

    // Clean units become items; the units of one fix span fold into a single item holding that span's clean text.
    private static List<Item> ToItems(string clean, List<Unit> units, IReadOnlyList<FixSpan> fixes)
    {
        var items = new List<Item>();
        foreach (var unit in units)
        {
            var fix = fixes.FirstOrDefault(f => unit.Start < f.End && f.Start < unit.End);
            if (fix is null)
            {
                items.Add(new Item(unit, null, unit.Text, unit.Start));
            }
            else if (items.Count > 0 && ReferenceEquals(items[^1].Fix, fix))
            {
                var open = items[^1];
                items[^1] = open with { Text = clean[open.Start..unit.End] };
            }
            else
            {
                items.Add(new Item(null, fix, unit.Text, unit.Start));
            }
        }
        return items;
    }

    private static List<Unit> Split(string text, bool byCharacter) => byCharacter ? SplitCharacters(text) : SplitWords(text);

    private static List<Unit> SplitWords(string text)
    {
        var units = new List<Unit>();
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
                var word = text[start..i];
                var key = KeyOf(word);
                if (key.Length > 0)
                {
                    units.Add(new Unit(word, key, start, i));
                }
                start = -1;
            }
        }
        return units;
    }

    private static List<Unit> SplitCharacters(string text)
    {
        var units = new List<Unit>();
        var index = 0;
        foreach (var rune in text.EnumerateRunes())
        {
            var end = index + rune.Utf16SequenceLength;
            var piece = rune.ToString();
            if (Rune.IsWhiteSpace(rune))
            {
                index = end;
                continue;
            }
            var isWordPart = IsWordPart(rune);
            var isMark = IsMark(rune);
            if (units.Count > 0 && (isMark || !isWordPart))
            {
                var last = units[^1];
                units[^1] = last with
                {
                    Text = last.Text + piece,
                    Key = isMark ? last.Key + piece.ToLowerInvariant() : last.Key,
                    End = end,
                };
            }
            else if (isWordPart || isMark)
            {
                units.Add(new Unit(piece, piece.ToLowerInvariant(), index, end));
            }
            index = end;
        }
        return units;
    }

    private static string KeyOf(string word)
    {
        var key = new StringBuilder();
        foreach (var rune in word.EnumerateRunes().Where(r => IsWordPart(r) || IsMark(r)))
        {
            key.Append(rune.ToString().ToLowerInvariant());
        }
        return key.ToString();
    }

    private static bool IsWordPart(Rune rune) => Rune.IsLetterOrDigit(rune);

    private static bool IsMark(Rune rune) => Rune.GetUnicodeCategory(rune) is
        UnicodeCategory.NonSpacingMark or UnicodeCategory.SpacingCombiningMark or UnicodeCategory.EnclosingMark;

    private static bool HasSpacelessScript(string text) => text.EnumerateRunes().Any(r => r.Value is
        (>= 0x0E00 and <= 0x0EFF) or (>= 0x1000 and <= 0x109F) or (>= 0x1780 and <= 0x17FF) or (>= 0x3040 and <= 0x30FF)
        or (>= 0x3400 and <= 0x4DBF) or (>= 0x4E00 and <= 0x9FFF) or (>= 0x20000 and <= 0x2A6DF));
}
