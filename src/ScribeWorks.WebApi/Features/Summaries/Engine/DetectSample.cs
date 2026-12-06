using ScribeWorks.WebApi.Features.Recordings;

namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// The start of a transcript that Detect reads (D14): the first 10% of the duration, at least 3 and at most 10 minutes, cut
// after the last segment that ends inside that time. A recording shorter than 10 minutes is read whole.
public sealed record DetectSample(IReadOnlyList<TranscriptSegment> Segments, long FromMs, long ToMs, string Label)
{
    private const long MinimumMs = 3 * 60_000;
    private const long MaximumMs = 10 * 60_000;

    public static DetectSample Take(TranscriptInput transcript)
    {
        var segments = transcript.Segments;
        var duration = transcript.DurationMs;
        string reason;
        IReadOnlyList<TranscriptSegment> taken;
        if (duration < MaximumMs)
        {
            taken = segments;
            reason = "whole recording";
        }
        else
        {
            var tenth = duration / 10;
            var limit = Math.Clamp(tenth, MinimumMs, MaximumMs);
            reason = "first 10%";
            if (tenth < MinimumMs)
            {
                reason = "first 3 min";
            }
            else if (tenth > MaximumMs)
            {
                reason = "first 10 min";
            }

            taken = segments.TakeWhile(s => s.EndMs <= limit).ToList();
            if (taken.Count == 0 && segments.Count > 0)
            {
                taken = [segments[0]];
            }
        }

        var from = taken.Count == 0 ? 0 : taken[0].StartMs;
        var to = taken.Count == 0 ? 0 : taken[^1].EndMs;
        return new DetectSample(taken, from, to, $"{RecordingLabels.Time(from)}–{RecordingLabels.Time(to)} ({reason})");
    }
}
