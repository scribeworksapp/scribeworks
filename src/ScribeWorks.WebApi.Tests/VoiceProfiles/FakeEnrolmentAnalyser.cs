using ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles;

// A queue of analyses: each call takes the next one. When the queue is empty the part is fine, with 9.4 s of speech.
public sealed class FakeEnrolmentAnalyser : IEnrolmentAnalyser
{
    private readonly Queue<ChunkAnalysis> _queue = new();

    public static ChunkAnalysis Fine(float[]? print = null) => new(9400, -20, 0, 20, false, null, print ?? FakeVoiceEmbedder.PrintOf(1f));

    public void Enqueue(ChunkAnalysis analysis) => _queue.Enqueue(analysis);

    public Task<ChunkAnalysis> AnalyseAsync(float[] samples16k, CancellationToken ct)
    {
        var print = FakeVoiceEmbedder.PrintOf(samples16k.Length == 0 ? 0f : samples16k[0]);
        var analysis = _queue.Count > 0 ? _queue.Dequeue() : Fine(print);
        if (analysis.Reason == null && analysis.Print == null)
        {
            analysis = analysis with { Print = print };
        }

        return Task.FromResult(analysis);
    }
}
