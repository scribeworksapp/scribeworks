using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// The real voice embedder: SherpaEngine's one CAM++ extractor, behind its one gate, with the result L2-normalised so a cosine is
// a dot product. The constructor loads nothing; the model loads on the first embed or the first Dim.
[RegisterSingleton(For = typeof(IVoiceEmbedder))]
public class SherpaVoiceEmbedder(SherpaEngine engine) : IVoiceEmbedder
{
    public string ModelSha => SpeakerModels.EMBEDDING_SHA;

    public int Dim => engine.Dim;

    public async Task<float[]> EmbedAsync(float[] samples16k, CancellationToken ct)
    {
        var embedding = await engine.EmbedAsync(samples16k, ct);
        Normalise(embedding);
        return embedding;
    }

    // Scales the vector in place to length 1. A vector of zeros has no direction and is left as it is.
    public static void Normalise(float[] embedding)
    {
        var sum = 0.0;
        foreach (var x in embedding)
        {
            sum += (double)x * x;
        }

        var norm = Math.Sqrt(sum);
        if (norm == 0 || double.IsNaN(norm))
        {
            return;
        }

        for (var i = 0; i < embedding.Length; i++)
        {
            embedding[i] = (float)(embedding[i] / norm);
        }
    }
}
