using ScribeWorks.WebApi.Features.Summaries.Engine;

namespace ScribeWorks.WebApi.Features.Cleanup.Engine;

// One request's worth of segments. FromIndex and ToIndex are the raw indexes of its first and last segment, both inclusive.
public sealed record CleanupPart(int PartIndex, IReadOnlyList<RawSegment> Segments)
{
    public int FromIndex => Segments[0].Index;

    public int ToIndex => Segments[^1].Index;
}

// Splits segments into parts that fit the model's window, never splitting a segment. A reply is about as long as its input,
// so a part's input may use only 40% of the window (SCR-3's estimator, and its cap on a part), less what the prompt itself takes.
public static class CleanupParts
{
    public const double WINDOW_SHARE_PER_PART = 0.4;

    // Characters a numbered line adds to its text: the marker, the number, a space and the line break.
    private const int LINE_OVERHEAD = 10;

    public static int BudgetTokens(int contextTokens, int promptTokens)
        => Math.Clamp((int)(Math.Max(1, contextTokens) * WINDOW_SHARE_PER_PART) - promptTokens, 1, TokenEstimate.MAX_PART_TOKENS);

    public static IReadOnlyList<CleanupPart> Split(IReadOnlyList<RawSegment> segments, int budgetTokens)
    {
        var parts = new List<CleanupPart>();
        var current = new List<RawSegment>();
        var used = 0;
        foreach (var segment in segments)
        {
            var tokens = TokenEstimate.TokensOf(segment.Text.Length + LINE_OVERHEAD);
            if (current.Count > 0 && used + tokens > budgetTokens)
            {
                parts.Add(new CleanupPart(parts.Count, current));
                current = [];
                used = 0;
            }
            current.Add(segment);
            used += tokens;
        }
        if (current.Count > 0)
        {
            parts.Add(new CleanupPart(parts.Count, current));
        }
        return parts;
    }
}
