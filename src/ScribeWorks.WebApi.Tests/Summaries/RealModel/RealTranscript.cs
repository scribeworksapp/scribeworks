using ScribeWorks.WebApi.Features.Recordings.Contracts;

namespace ScribeWorks.WebApi.Tests.Summaries.RealModel;

// A transcript written for the opt-in real-model tests: one "m:ss text" (or "h:mm:ss text") line per segment, plus the length
// and the language the recording is said to be in. Every person and company in them is made up.
public sealed record RealTranscript(string Title, string Language, long DurationMs, string ExpectedTemplate, IReadOnlyList<SegmentInput> Segments)
{
    public static RealTranscript Parse(string title, string language, string duration, string expectedTemplate, string lines, int stretch = 1)
    {
        var segments = new List<SegmentInput>();
        foreach (var line in lines.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var space = line.IndexOf(' ');
            segments.Add(new SegmentInput((int)(ToMs(line[..space]) * stretch), 0, line[(space + 1)..]));
        }

        var withEnds = segments
            .Select((s, i) => s with { EndMs = i + 1 < segments.Count ? segments[i + 1].StartMs : (int)(ToMs(duration) * stretch) })
            .ToList();
        return new RealTranscript(title, language, ToMs(duration) * stretch, expectedTemplate, withEnds);
    }

    private static long ToMs(string time)
    {
        var parts = time.Split(':').Select(int.Parse).ToArray();
        var seconds = parts.Length == 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
        return seconds * 1000L;
    }
}
