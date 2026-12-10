using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles;

// A voice embedder with no model: the print is made from the first sample's value, so the same first sample gives the same print
// and different ones give prints that don't match. ModelSha can be set to test a model change.
public sealed class FakeVoiceEmbedder : IVoiceEmbedder
{
    public const int DIM = 192;

    public string ModelSha { get; set; } = SpeakerModels.EMBEDDING_SHA;

    public int Dim => DIM;

    public Task<float[]> EmbedAsync(float[] samples16k, CancellationToken ct) => Task.FromResult(PrintOf(samples16k.Length == 0 ? 0f : samples16k[0]));

    // One-hot at the sample's value (1 to 191), so its length is 1 and two values never overlap.
#pragma warning disable AG0018 // a print is a float[] by contract
    public static float[] PrintOf(float first)
    {
        var print = new float[DIM];
        print[Math.Abs((int)first) % DIM] = 1f;
        return print;
    }
#pragma warning restore AG0018
}
