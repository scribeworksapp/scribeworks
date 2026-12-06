using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Contracts;

namespace ScribeWorks.WebApi.Features.Speakers;

// Up to three clips of one speaker talking alone, spread across the recording.
public static class SpeakerSamples
{
    public const int MIN_MS = 3000;
    public const int MAX_MS = 15000;
    private const int MAX_SAMPLES = 3;

    public static IReadOnlyList<SpeakerSample> Of(IReadOnlyList<RecordingSegment> speakerSegments)
    {
        var fitting = speakerSegments
            .Where(s => s.EndMs - s.StartMs is >= MIN_MS and <= MAX_MS)
            .OrderBy(s => s.StartMs)
            .ThenBy(s => s.Index)
            .ToList();
        var picked = fitting.Count <= MAX_SAMPLES
            ? fitting
            : Enumerable.Range(0, MAX_SAMPLES).Select(i => fitting[i * (fitting.Count - 1) / (MAX_SAMPLES - 1)]).ToList();
        return picked.Select(s => new SpeakerSample((int)s.StartMs, (int)s.EndMs, s.Text)).ToList();
    }
}
