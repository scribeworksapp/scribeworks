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
    private const int LongShared = 3;     // a long bullet that mixes two topics still matches on three shared words
    private const double LongShare = 0.3;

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
        var weights = Weights(tokenised);
        var endMs = segments.Max(s => s.EndMs);
        var lines = markdown.Replace("\r", "").Split('\n');
        var headings = 0;
        var overviewSeen = false;
        for (var i = 0; i < lines.Length; i++)
        {
            var line = lines[i].TrimEnd();
            if (HeadingPattern().IsMatch(line))
            {
                headings++;
                continue;
            }

            if (!BulletPattern().IsMatch(line))
            {
                // The first section's first prose line is the overview. A small model sometimes writes its points as plain lines
                // after it (and no bullets at all, as Thai did at 32k): those lines are points, so they become bullets.
                if (headings <= 1 && line.Trim().Length > 0)
                {
                    if (overviewSeen && BestStart(Tokenise(line), tokenised, weights) is { } point)
                    {
                        lines[i] = "- " + line.Trim() + " [" + RecordingLabels.Time(point) + "]";
                    }

                    overviewSeen = true;
                }

                continue;
            }

            var body = NamePattern().Replace(OwnerPattern().Replace(BulletPattern().Replace(line, ""), ""), "");
            var times = TimePattern().Matches(line);
            if (times.Count == 0)
            {
                var startMs = BestStart(Tokenise(body), tokenised, weights);
                if (startMs != null)
                {
                    lines[i] = line + " [" + RecordingLabels.Time(startMs.Value) + "]";
                }
            }
            else if (times.Count == 1 && CorrectedStart(Tokenise(body), times[0], endMs, tokenised, weights) is { } corrected)
            {
                lines[i] = line.Remove(times[0].Index, times[0].Length).Insert(times[0].Index, "[" + RecordingLabels.Time(corrected) + "]");
            }
        }

        return string.Join('\n', lines);
    }

    // A model time whose segment does not match the bullet (fewer than MinShared words or under MinShare of them, so a segment
    // that shares only the topic word still fails) is wrong when another segment matches well, by the same thresholds as for an
    // untimed bullet. The better segment's time then replaces it; with no good match the model's time stays.
    private static long? CorrectedStart(HashSet<string> bullet, Match time, long endMs, List<(long StartMs, HashSet<string> Tokens)> segments, Dictionary<string, double> weights)
    {
        if (bullet.Count == 0)
        {
            return null;
        }

        var at = (((time.Groups[1].Success ? long.Parse(time.Groups[1].Value) : 0) * 60 + long.Parse(time.Groups[2].Value)) * 60
            + long.Parse(time.Groups[3].Value)) * 1000;
        if (at > endMs)
        {
            return null;  // a time past the recording end is the normaliser's to drop (D2), not ours to fix
        }

        var named = segments.LastOrDefault(s => s.StartMs <= at);
        if (named.Tokens != null && Matches(bullet, named.Tokens))
        {
            return null;
        }

        var best = BestStart(bullet, segments, weights);
        return best == null || best == named.StartMs ? null : best;
    }

    // Among the segments that match by the thresholds, the one whose shared words are rarest across the transcript wins (so
    // "deadlock" outweighs "transaction" in a lecture about transactions); the earliest on a tie.
    private static long? BestStart(HashSet<string> bullet, List<(long StartMs, HashSet<string> Tokens)> segments, Dictionary<string, double> weights)
    {
        if (bullet.Count == 0)
        {
            return null;
        }

        long? best = null;
        var bestWeight = 0.0;
        foreach (var (startMs, tokens) in segments)
        {
            if (!Matches(bullet, tokens))
            {
                continue;
            }

            var weight = bullet.Where(tokens.Contains).Sum(t => weights.GetValueOrDefault(t, 1.0));
            if (weight > bestWeight)
            {
                bestWeight = weight;
                best = startMs;
            }
        }

        return best;
    }

    private static Dictionary<string, double> Weights(List<(long StartMs, HashSet<string> Tokens)> segments)
        => segments.SelectMany(s => s.Tokens).GroupBy(t => t, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => Math.Log(1.0 + (double)segments.Count / g.Count()), StringComparer.Ordinal);

    private static bool Matches(HashSet<string> bullet, HashSet<string> segment)
    {
        var shared = bullet.Count(segment.Contains);
        return shared >= MinShared && (shared >= MinShare * bullet.Count || (shared >= LongShared && shared >= LongShare * bullet.Count));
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

    // "Dana will write ...": the model's name for the owner is not a word of the transcript's topic, and it is often wrong.
    [GeneratedRegex(@"\b\p{Lu}\p{L}+(?=\s+(?:will|should|must|owns|to|can)\b)")]
    private static partial Regex NamePattern();

    [GeneratedRegex(@"^#{1,6}\s+\S")]
    private static partial Regex HeadingPattern();

    [GeneratedRegex(@"\[(?:(\d+):)?(\d{1,2}):(\d{2})\]")]
    private static partial Regex TimePattern();  // a time anywhere counts: models write "[00:11]." or put it mid-line
}
