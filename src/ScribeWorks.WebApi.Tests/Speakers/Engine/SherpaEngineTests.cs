using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers.Engine;

// The one native engine on real audio. Needs ffmpeg and the two models (EngineRequirements): Ignored locally without them,
// required in CI.
[TestFixture]
[NonParallelizable]
public class SherpaEngineTests
{
    [Test, CancelAfter(120000)]
    public async Task Embed_WhileADiarizeRuns_ShouldRunBetweenWindows()
    {
        EngineRequirements.RequireFfmpeg();
        EngineRequirements.RequireModels(SpeakerModels.Folder);
        using var engine = new SherpaEngine();
        var diarizer = new SherpaSpeakerDiarizer(engine);
        // Progress above the decode share is first reported from inside the native segmentation callback, while
        // SegmentAsync holds the gate, so the embed below is queued behind a call that is really running.
        var segmenting = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var progress = new SyncProgress(value =>
        {
            if (value > DECODE_SHARE)
            {
                segmenting.TrySetResult();
            }
        });

        var diarize = diarizer.DiarizeAsync(Clip("two-voices.mp3"), null, wantVoices: false, progress, CancellationToken.None);
        (await Task.WhenAny(segmenting.Task, Task.Delay(TimeSpan.FromSeconds(60)))).ShouldBeSameAs(segmenting.Task, "the diarize never reached segmentation");
        var embedding = await engine.EmbedAsync(new float[16000], CancellationToken.None);

        embedding.Length.ShouldBe(engine.Dim);
        diarize.IsCompleted.ShouldBeFalse("the embed waited for the whole run instead of one native call");
        (await diarize).Turns.ShouldNotBeEmpty();
    }

    // The decode share the diarizer reports before it reaches the first window.
    private const int DECODE_SHARE = 10;

    private sealed class SyncProgress(Action<int> onReport) : IProgress<int>
    {
        public void Report(int value) => onReport(value);
    }

    private static string Clip(string name)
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
