namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// The raw pyannote segments of 16 kHz mono audio: Cluster is the segmenter's own local speaker, with no join and no fold.
public interface ISpeakerSegmenter
{
    Task<IReadOnlyList<SpeakerTurn>> SegmentAsync(float[] samples16k, CancellationToken ct);
}
