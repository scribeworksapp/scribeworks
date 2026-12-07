using System.Text;
using ScribeWorks.WebApi.Features.Recordings;

namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// Splits a transcript into parts that each fit the token budget, only between segments, repeating the last segment of a
// part at the start of the next. A single segment bigger than the budget is a part of its own.
public static class TranscriptSplitter
{
    public static string Line(TranscriptSegment segment)
        => segment.Speaker == null
            ? $"[{RecordingLabels.Time(segment.StartMs)}] {segment.Text.Trim()}"
            : $"[{RecordingLabels.Time(segment.StartMs)}] {segment.Speaker}: {segment.Text.Trim()}";

    public static IReadOnlyList<TranscriptPart> Split(IReadOnlyList<TranscriptSegment> segments, int budgetTokens)
    {
        var parts = new List<TranscriptPart>();
        var start = 0;
        while (start < segments.Count || parts.Count == 0)
        {
            var text = new StringBuilder();
            var end = start;
            var used = 0;
            while (end < segments.Count)
            {
                var line = Line(segments[end]) + "\n";
                var tokens = TokenEstimate.TokensOf(line.Length);
                if (end > start && used + tokens > budgetTokens)
                {
                    break;
                }

                text.Append(line);
                used += tokens;
                end++;
            }

            var last = Math.Max(start, end - 1);
            parts.Add(new TranscriptPart(
                parts.Count,
                segments.Count == 0 ? 0 : segments[start].Index,
                segments.Count == 0 ? 0 : segments[last].Index,
                text.ToString()));
            if (end >= segments.Count)
            {
                break;
            }

            // One segment of overlap, unless that would not move forward.
            start = end - 1 > start ? end - 1 : end;
        }

        return parts;
    }
}
