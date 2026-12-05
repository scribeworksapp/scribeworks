using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using ScribeWorks.WebApi.Features.Recordings;

namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// Gives a bullet that came back without a time the start time of the transcript segment its words match best (D28). The
// prompt still asks the model for a time on every bullet; this is the fallback in code, so it works on any model.
//
// Matching: a bullet and a segment are each turned into a set of tokens. Words in a script written with spaces are lowercased
// and cut to their first 6 letters (so "plumber" matches "plumbing"), skipping very short words and a few common ones.
// Scripts written without spaces are cut into overlapping character n-grams: trigrams for Thai, Lao, Khmer and Myanmar, bigrams
// for Han and kana. The score is the share of the bullet's tokens found in the segment; the best segment wins (the earliest
// on a tie), and only when at least MinShared tokens are shared and the share is at least MinShare. Otherwise the bullet is
// left without a time.
public static partial class TimeMatcher
{
    private const double MinShare = 0.4;
    private const int MinShared = 2;

    private static readonly HashSet<string> Stop = new(StringComparer.Ordinal)
    {
        "the", "and", "for", "was", "are", "that", "this", "with", "they", "have", "has", "will", "from", "not", "but", "you", "can", "his", "her", "its", "were",
    };

    public static string FillMissing(string markdown, IReadOnlyList<TranscriptSegment> segments)
    {
        if (segments.Count == 0)
        {
            return markdown;
        }

        var tokenised = segments.Select(s => (s.StartMs, Tokens: Tokenise(s.Text))).ToList();
        var lines = markdown.Replace("\r", "").Split('\n');
        for (var i = 0; i < lines.Length; i++)
        {
            var line = lines[i].TrimEnd();
            if (!BulletPattern().IsMatch(line) || TimePattern().IsMatch(line))
            {
                continue;
            }

            var body = OwnerPattern().Replace(BulletPattern().Replace(line, ""), "");
            var startMs = BestStart(Tokenise(body), tokenised);
            if (startMs != null)
            {
                lines[i] = line + " [" + RecordingLabels.Time(startMs.Value) + "]";
            }
        }

        return string.Join('\n', lines);
    }

    private static long? BestStart(HashSet<string> bullet, List<(long StartMs, HashSet<string> Tokens)> segments)
    {
        if (bullet.Count == 0)
        {
            return null;
        }

        long? best = null;
        var bestShared = 0;
        foreach (var (startMs, tokens) in segments)
        {
            var shared = bullet.Count(tokens.Contains);
            if (shared > bestShared)
            {
                bestShared = shared;
                best = startMs;
            }
        }

        return bestShared >= MinShared && bestShared >= MinShare * bullet.Count ? best : null;
    }

    private static HashSet<string> Tokenise(string text)
    {
        var tokens = new HashSet<string>(StringComparer.Ordinal);
        var run = new StringBuilder();
        var kind = Kind.None;
        foreach (var rune in text.EnumerateRunes().Append(new Rune(' ')))
        {
            var category = Rune.GetUnicodeCategory(rune);
            var isWordChar = rune.Value > 0xFFFF || char.IsLetterOrDigit((char)rune.Value) || IsMark(category);
            var next = !isWordChar ? Kind.None : KindOf(rune.Value);
            if (next != kind && run.Length > 0)
            {
                Flush(run.ToString(), kind, tokens);
                run.Clear();
            }

            kind = next;
            if (next != Kind.None)
            {
                run.Append(rune.ToString().ToLowerInvariant());
            }
        }

        return tokens;
    }

    private static bool IsMark(UnicodeCategory category)
        => category is UnicodeCategory.NonSpacingMark or UnicodeCategory.SpacingCombiningMark or UnicodeCategory.EnclosingMark;

    private static void Flush(string run, Kind kind, HashSet<string> tokens)
    {
        switch (kind)
        {
            case Kind.Spaced:
                if ((run.Length >= 3 && !Stop.Contains(run)) || run.All(char.IsDigit))
                {
                    tokens.Add(run.Length > 6 ? run[..6] : run);
                }

                break;
            case Kind.Trigram:
                AddGrams(run, 3, tokens);
                break;
            case Kind.Bigram:
                AddGrams(run, 2, tokens);
                break;
        }
    }

    private static void AddGrams(string run, int size, HashSet<string> tokens)
    {
        if (run.Length < size)
        {
            tokens.Add(run);
            return;
        }

        for (var i = 0; i + size <= run.Length; i++)
        {
            tokens.Add(run.Substring(i, size));
        }
    }

    private static Kind KindOf(int code) => code switch
    {
        (>= 0x0E00 and <= 0x0EFF) or (>= 0x1000 and <= 0x109F) or (>= 0x1780 and <= 0x17FF) => Kind.Trigram,
        (>= 0x3040 and <= 0x30FF) or (>= 0x3400 and <= 0x4DBF) or (>= 0x4E00 and <= 0x9FFF) or (>= 0x20000 and <= 0x2FFFF) => Kind.Bigram,
        _ => Kind.Spaced,
    };

    private enum Kind
    {
        None,
        Spaced,
        Trigram,
        Bigram,
    }

    [GeneratedRegex(@"^\s*[-*]\s+")]
    private static partial Regex BulletPattern();

    [GeneratedRegex(@"^\s*\*\*[^*]{1,60}:\*\*\s*")]
    private static partial Regex OwnerPattern();

    [GeneratedRegex(@"\[(?:\d+:)?\d{1,2}:\d{2}\]")]
    private static partial Regex TimePattern();  // a time anywhere counts: models write "[00:11]." or put it mid-line
}
