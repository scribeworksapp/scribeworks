using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles;
using ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;
using ScribeWorks.WebApi.Tests.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Checks;

// The real analyser on real clips, over one engine. Needs ffmpeg and the two models (EngineRequirements): Ignored locally without
// them, required in CI. The engine and the analyser are built once, so each model loads once.
[TestFixture]
[NonParallelizable]
public class EnrolmentAnalyserTests
{
    private const int SAMPLE_RATE = 16000;

    private static SherpaEngine engine = null!;
    private static SherpaVoiceEmbedder embedder = null!;
    private static EnrolmentAnalyser analyser = null!;

    [OneTimeSetUp]
    public void CreateEngine()
    {
        engine = new SherpaEngine();
        embedder = new SherpaVoiceEmbedder(engine);
        analyser = new EnrolmentAnalyser(new SherpaSpeakerSegmenter(engine), embedder);
    }

    [OneTimeTearDown]
    public void DisposeEngine() => engine.Dispose();

    [Test]
    public async Task OneVoice_ShouldGiveAPrintAndNoReason()
    {
        var samples = await ReadClipAsync("one-voice.mp3", 9500);

        var analysis = await analyser.AnalyseAsync(samples, CancellationToken.None);

        analysis.Reason.ShouldBeNull();
        analysis.Print.ShouldNotBeNull();
        analysis.Print.Length.ShouldBe(embedder.Dim);
        analysis.Print.Sum(x => (double)x * x).ShouldBe(1, 1e-3);
        analysis.AnotherVoice.ShouldBeFalse();
    }

    [Test]
    public async Task TwoVoices_ShouldBeAnotherVoice()
    {
        var samples = await ReadClipAsync("two-voices.mp3", 20_000);

        var analysis = await analyser.AnalyseAsync(samples, CancellationToken.None);

        analysis.Reason.ShouldBe(ChunkReasons.ANOTHER_VOICE);
        analysis.AnotherVoice.ShouldBeTrue();
        analysis.Print.ShouldBeNull();
    }

    [Test]
    public async Task Silence_ShouldBeTooQuiet()
    {
        EngineRequirements.RequireModels(SpeakerModels.Folder);

        var analysis = await analyser.AnalyseAsync(new float[10 * SAMPLE_RATE], CancellationToken.None);

        analysis.Reason.ShouldBe(ChunkReasons.TOO_QUIET);
        analysis.Print.ShouldBeNull();
    }

    [Test]
    public async Task ShortSpeech_ShouldBeTooShort()
    {
        var samples = await ReadClipAsync("one-voice.mp3", 4000);

        var analysis = await analyser.AnalyseAsync(samples, CancellationToken.None);

        analysis.Reason.ShouldBe(ChunkReasons.TOO_SHORT);
        analysis.Print.ShouldBeNull();
    }

    [Test]
    public async Task Clipped_ShouldBeClipped()
    {
        var samples = (await ReadClipAsync("one-voice.mp3", 9500)).Select(x => Math.Clamp(x * 8, -1f, 1f)).ToArray();

        var analysis = await analyser.AnalyseAsync(samples, CancellationToken.None);

        analysis.Reason.ShouldBe(ChunkReasons.CLIPPED);
    }

    [Test]
    public async Task Quiet_ShouldBeTooQuiet()
    {
        var samples = (await ReadClipAsync("one-voice.mp3", 9500)).Select(x => x * 0.003f).ToArray();

        var analysis = await analyser.AnalyseAsync(samples, CancellationToken.None);

        analysis.Reason.ShouldBe(ChunkReasons.TOO_QUIET);
    }

    [Test, CancelAfter(120000)]
    public async Task Analyse_WhenCancelled_ShouldThrowAndReleaseTheGate()
    {
        var samples = await ReadClipAsync("one-voice.mp3", 9500);
        using var cancelled = new CancellationTokenSource();
        await cancelled.CancelAsync();

        Exception? thrown = null;
        try
        {
            await analyser.AnalyseAsync(samples, cancelled.Token);
        }
        catch (OperationCanceledException exception)
        {
            thrown = exception;
        }

        thrown.ShouldBeAssignableTo<OperationCanceledException>();
        var after = analyser.AnalyseAsync(samples, CancellationToken.None);
        (await Task.WhenAny(after, Task.Delay(TimeSpan.FromSeconds(90)))).ShouldBeSameAs(after, "the gate was not released");
        (await after).Reason.ShouldBeNull();
    }

    private static Task<float[]> ReadClipAsync(string name, int lengthMs)
    {
        EngineRequirements.RequireFfmpeg();
        EngineRequirements.RequireModels(SpeakerModels.Folder);
        return FfmpegPcmReader.ReadAsync(ClipPath(name), 0, lengthMs, CancellationToken.None);
    }

    private static string ClipPath(string name)
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory != null && !File.Exists(Path.Combine(directory.FullName, "Speakers", "Engine", "Audio", name)))
        {
            directory = directory.Parent;
        }

        directory.ShouldNotBeNull($"the clip {name} was not found above the test output folder");
        return Path.Combine(directory.FullName, "Speakers", "Engine", "Audio", name);
    }
}
