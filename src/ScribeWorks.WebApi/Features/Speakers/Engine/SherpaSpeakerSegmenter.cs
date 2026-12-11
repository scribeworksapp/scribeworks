using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// The real segmenter: pyannote's raw segments from SherpaEngine, behind its one gate. Cluster is pyannote's own local speaker
// for this one call; nothing is joined or folded, so a short second voice stays. The constructor loads nothing.
[RegisterSingleton(For = typeof(ISpeakerSegmenter))]
public class SherpaSpeakerSegmenter(SherpaEngine engine) : ISpeakerSegmenter
{
    public Task<IReadOnlyList<SpeakerTurn>> SegmentAsync(float[] samples16k, CancellationToken ct) => engine.SegmentAsync(samples16k, null, ct);
}
