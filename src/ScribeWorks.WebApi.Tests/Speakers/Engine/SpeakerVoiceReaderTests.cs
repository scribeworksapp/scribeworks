using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers.Engine;

// The real voice reader on real clips, through a small in-test blob store. Needs ffmpeg and the two models (EngineRequirements):
// Ignored locally without them, required in CI. One engine for the fixture, so each model loads once.
[TestFixture]
[NonParallelizable]
public class SpeakerVoiceReaderTests
{
    private static SherpaEngine engine = null!;

    [OneTimeSetUp]
    public void CreateEngine() => engine = new SherpaEngine();

    [OneTimeTearDown]
    public void DisposeEngine() => engine.Dispose();

    [Test]
    public void Pick_ShouldKeepTheTwentyLongestTurnsOfAtLeastASecond()
    {
        var turns = Enumerable.Range(0, 30).Select(i => new SpeakerTurn(i * 10_000, i * 10_000 + 1000 + i * 10, 1))
            .Append(new SpeakerTurn(400_000, 400_999, 1))
            .ToList();

        var picked = SherpaSpeakerVoiceReader.Pick(turns);

        picked.Count.ShouldBe(20);
        picked.ShouldAllBe(turn => turn.EndMs - turn.StartMs >= SpeakerTuning.MIN_PIECE_MS);
        picked.Min(turn => turn.EndMs - turn.StartMs).ShouldBe(1100);
    }

    [Test]
    public async Task Voices_ShouldBeCloserToTheDiarizersVoiceOfTheSameSpeakerThanTheOther()
    {
        RequireEngine();
        var diarization = await new SherpaSpeakerDiarizer(engine)
            .DiarizeAsync(ClipPath("two-voices.mp3"), null, wantVoices: true, new Progress<int>(), CancellationToken.None);
        diarization.Voices.Count.ShouldBe(2);
        var reader = new SherpaSpeakerVoiceReader(new OneClipStore(ClipPath("two-voices.mp3")), engine);

        var voices = await reader.VoicesAsync("recordings/a.mp3", TurnsBySpeaker(diarization.Turns), CancellationToken.None);

        voices.Keys.Order().ShouldBe(diarization.Voices.Keys.Order());
        foreach (var speaker in voices.Keys)
        {
            var other = voices.Keys.Single(k => k != speaker);
            Cosine(voices[speaker].Print, diarization.Voices[speaker].Print)
                .ShouldBeGreaterThan(Cosine(voices[speaker].Print, diarization.Voices[other].Print));
            voices[speaker].SpeechMs.ShouldBeGreaterThan(0);
        }
    }

    [Test]
    public async Task Voices_ShouldOpenTheBlobByKeyAndDisposeIt()
    {
        RequireEngine();
        var store = new OneClipStore(ClipPath("one-voice.mp3"));
        var reader = new SherpaSpeakerVoiceReader(store, engine);

        await reader.VoicesAsync("recordings/some-key.mp3", new Dictionary<int, IReadOnlyList<SpeakerTurn>> { [1] = [new(1000, 6000, 1)] }, CancellationToken.None);

        store.KeysAsked.ShouldBe(["recordings/some-key.mp3"]);
        File.Exists(store.CopyPath!).ShouldBeFalse("the local copy was not disposed");
    }

    [Test]
    public async Task Voices_ForASpeakerWithNoTurnOver1s_ShouldGiveNoVoice()
    {
        RequireEngine();
        var reader = new SherpaSpeakerVoiceReader(new OneClipStore(ClipPath("one-voice.mp3")), engine);
        var turns = new Dictionary<int, IReadOnlyList<SpeakerTurn>>
        {
            [1] = [new(0, 900, 1), new(2000, 2999, 1)],
            [2] = [new(1000, 6000, 2)],
        };

        var voices = await reader.VoicesAsync("k", turns, CancellationToken.None);

        voices.Keys.ShouldBe([2]);
    }

    private static void RequireEngine()
    {
        EngineRequirements.RequireFfmpeg();
        EngineRequirements.RequireModels(SpeakerModels.Folder);
    }

    private static IReadOnlyDictionary<int, IReadOnlyList<SpeakerTurn>> TurnsBySpeaker(IReadOnlyList<SpeakerTurn> turns) =>
        turns.GroupBy(turn => turn.Cluster).ToDictionary(group => group.Key, group => (IReadOnlyList<SpeakerTurn>)group.ToList());

    private static double Cosine(float[] a, float[] b)
    {
        double Norm(float[] v) => Math.Sqrt(v.Sum(x => (double)x * x));
        return a.Zip(b, (x, y) => (double)x * y).Sum() / (Norm(a) * Norm(b));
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

    // Answers every key with its own temp copy of one clip, which disposing deletes, as a store that has to fetch a blob does.
    private sealed class OneClipStore(string clip) : IBlobStore
    {
        private readonly List<string> keysAsked = [];

        public IReadOnlyList<string> KeysAsked => keysAsked;

        public string? CopyPath { get; private set; }

        public Task<LocalBlobFile> GetLocalFileAsync(string key, CancellationToken cancellationToken)
        {
            keysAsked.Add(key);
            CopyPath = Path.Combine(Path.GetTempPath(), $"scribeworks-test-{Guid.NewGuid():N}.mp3");
            File.Copy(clip, CopyPath);
            return Task.FromResult(new LocalBlobFile(CopyPath, deleteOnDispose: true));
        }

        public Task<long> SaveAsync(string key, Stream content, CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task<BlobContent?> OpenReadAsync(string key, CancellationToken cancellationToken) => throw new NotSupportedException();

        public long? FreeBytes() => null;
    }
}
