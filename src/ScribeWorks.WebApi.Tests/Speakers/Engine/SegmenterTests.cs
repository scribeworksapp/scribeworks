using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers.Engine;

// The real segmenter on real clips. Needs ffmpeg and the two models (EngineRequirements): Ignored locally without them,
// required in CI. One engine for the fixture, so each model loads once.
[TestFixture]
[NonParallelizable]
public class SegmenterTests
{
    // The decode share the diarizer reports before it reaches the first window.
    private const int DECODE_SHARE = 10;

    private static SherpaEngine engine = null!;
    private static SherpaSpeakerSegmenter segmenter = null!;

    [OneTimeSetUp]
    public void CreateEngine()
    {
        engine = new SherpaEngine();
        segmenter = new SherpaSpeakerSegmenter(engine);
    }

    [OneTimeTearDown]
    public void DisposeEngine() => engine.Dispose();

    [Test]
    public async Task Segment_OfTwoVoices_ShouldGiveTwoLocalSpeakers()
    {
        var samples = await ReadClipAsync("two-voices.mp3");

        var turns = await segmenter.SegmentAsync(samples, CancellationToken.None);

        turns.Select(turn => turn.Cluster).Distinct().Count().ShouldBe(2);
        turns.ShouldAllBe(turn => turn.StartMs >= 0 && turn.EndMs > turn.StartMs);
        turns.Select(turn => turn.StartMs).ShouldBe(turns.Select(turn => turn.StartMs).Order());
    }

    [Test, CancelAfter(120000)]
    public async Task Segment_WhileADiarizeRuns_ShouldWaitAtMostOneWindow()
    {
        var samples = await ReadClipAsync("one-voice.mp3");
        var diarizer = new SherpaSpeakerDiarizer(engine);
        // Progress above the decode share is first reported from inside the native segmentation callback, while the gate is held.
        var segmenting = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var progress = new SyncProgress(value =>
        {
            if (value > DECODE_SHARE)
            {
                segmenting.TrySetResult();
            }
        });

        var diarize = diarizer.DiarizeAsync(ClipPath("two-voices.mp3"), null, wantVoices: false, progress, CancellationToken.None);
        (await Task.WhenAny(segmenting.Task, Task.Delay(TimeSpan.FromSeconds(60)))).ShouldBeSameAs(segmenting.Task, "the diarize never reached segmentation");
        var turns = await segmenter.SegmentAsync(samples, CancellationToken.None);

        turns.ShouldNotBeEmpty();
        diarize.IsCompleted.ShouldBeFalse("the segmenter waited for the whole run instead of one native call");
        (await diarize).Turns.ShouldNotBeEmpty();
    }

    private static Task<float[]> ReadClipAsync(string name)
    {
        EngineRequirements.RequireFfmpeg();
        EngineRequirements.RequireModels(SpeakerModels.Folder);
        return FfmpegPcmReader.ReadAsync(ClipPath(name), 0, 60_000, CancellationToken.None);
    }

    private sealed class SyncProgress(Action<int> onReport) : IProgress<int>
    {
        public void Report(int value) => onReport(value);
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
