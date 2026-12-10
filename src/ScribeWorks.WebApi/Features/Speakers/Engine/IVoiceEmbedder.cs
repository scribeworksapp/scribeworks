namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// Turns 16 kHz mono speech into one voice print. The real one goes through SherpaEngine, so it shares its gate.
public interface IVoiceEmbedder
{
    // The sha256 of the embedding model file, as pinned in SpeakerModels.EMBEDDING_SHA.
    string ModelSha { get; }

    int Dim { get; }

    // The L2-normalised embedding of the samples.
    Task<float[]> EmbedAsync(float[] samples16k, CancellationToken ct);
}
