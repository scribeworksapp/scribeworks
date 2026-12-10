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
        var progress = new Progress<int>();

        var diarize = diarizer.DiarizeAsync(Clip("two-voices.mp3"), null, wantVoices: false, progress, CancellationToken.None);
        var embedding = await engine.EmbedAsync(new float[16000], CancellationToken.None);

        embedding.Length.ShouldBe(engine.Dim);
        diarize.IsCompleted.ShouldBeFalse("the embed waited for the whole run instead of one native call");
        (await diarize).Turns.ShouldNotBeEmpty();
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
