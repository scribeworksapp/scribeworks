using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers.Engine;

// The real embedder on the real CAM++ model. The model tests need the two model files (EngineRequirements) but not ffmpeg:
// Ignored locally without them, required in CI. One engine for the fixture, so the model loads once.
[TestFixture]
[NonParallelizable]
public class VoiceEmbedderTests
{
    private static SherpaEngine engine = null!;
    private static SherpaVoiceEmbedder embedder = null!;

    [OneTimeSetUp]
    public void CreateEngine()
    {
        engine = new SherpaEngine();
        embedder = new SherpaVoiceEmbedder(engine);
    }

    [OneTimeTearDown]
    public void DisposeEngine() => engine.Dispose();

    [Test]
    public void ModelSha_ShouldBeTheEmbeddingSha()
    {
        embedder.ModelSha.ShouldBe(SpeakerModels.EMBEDDING_SHA);
    }

    [Test]
    public void Normalise_ShouldScaleToLengthOne()
    {
        float[] normalised = [3f, 4f];
        SherpaVoiceEmbedder.Normalise(normalised);

        normalised.ShouldBe([0.6f, 0.8f], 1e-6f);
    }

    [Test]
    public void Normalise_OfZeros_ShouldReturnThemUnchanged()
    {
        float[] normalised = [0f, 0f, 0f];
        SherpaVoiceEmbedder.Normalise(normalised);

        normalised.ShouldBe([0f, 0f, 0f]);
    }

    [Test]
    public async Task Embed_ShouldGiveANormalisedPrintOfDim()
    {
        EngineRequirements.RequireModels(SpeakerModels.Folder);

        var print = await embedder.EmbedAsync(Noise(seconds: 3), CancellationToken.None);

        print.Length.ShouldBe(embedder.Dim);
        Norm(print).ShouldBe(1.0, 1e-3);
    }

    // sherpa-onnx issue 4201: CAM++ on silence can give unstable embeddings. Two lengths of pure silence must still give prints
    // that point the same way, or a profile made in a quiet room would depend on how long the quiet lasted.
    [Test]
    public async Task Embed_OfSilence2p0And2p3Seconds_ShouldScoreAtLeast0p98()
    {
        EngineRequirements.RequireModels(SpeakerModels.Folder);

        var shorter = await embedder.EmbedAsync(new float[(int)(2.0 * FfmpegPcmReader.SAMPLE_RATE)], CancellationToken.None);
        var longer = await embedder.EmbedAsync(new float[(int)(2.3 * FfmpegPcmReader.SAMPLE_RATE)], CancellationToken.None);

        shorter.ShouldAllBe(x => !float.IsNaN(x) && !float.IsInfinity(x));
        longer.ShouldAllBe(x => !float.IsNaN(x) && !float.IsInfinity(x));
        Cosine(shorter, longer).ShouldBeGreaterThanOrEqualTo(0.98);
    }

    // Deterministic noise at a speech-like level.
    private static float[] Noise(int seconds)
    {
        var random = new Random(4201);
        return Enumerable.Range(0, seconds * FfmpegPcmReader.SAMPLE_RATE).Select(_ => (float)(random.NextDouble() * 0.2 - 0.1)).ToArray();
    }

    private static double Norm(float[] vector) => Math.Sqrt(vector.Sum(x => (double)x * x));

    private static double Cosine(float[] a, float[] b) => a.Zip(b, (x, y) => (double)x * y).Sum() / (Norm(a) * Norm(b));
}
