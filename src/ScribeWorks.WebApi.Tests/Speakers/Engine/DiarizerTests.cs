using System.Diagnostics;
using System.Text;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers.Engine;

// Runs the real engine on real clips. Needs ffmpeg and the two models (EngineRequirements): Ignored locally without them,
// required in CI. The limit setting is a process-wide variable, so these tests do not run alongside others.
[TestFixture]
[NonParallelizable]
public class DiarizerTests
{
    // One engine for the fixture: it loads each model on first use, so the models load once.
    private static SherpaEngine engine = null!;

    [OneTimeSetUp]
    public void CreateEngine() => engine = new SherpaEngine();

    [OneTimeTearDown]
    public void DisposeEngine() => engine.Dispose();

    // Seen with the example's default thresholds on the two clips: two voices give two clusters, one voice gives one.
    [Test]
    public async Task Diarize_WhenTwoPeopleTakeTurns_ShouldFindTwoClusters()
    {
        var turns = await Diarize(Clip("two-voices.mp3"), expectedSpeakers: null);

        turns.Select(turn => turn.Cluster).Distinct().Count().ShouldBe(2);
        turns.ShouldAllBe(turn => turn.StartMs >= 0 && turn.EndMs > turn.StartMs);
        turns.Select(turn => turn.StartMs).ShouldBe(turns.Select(turn => turn.StartMs).Order());
        turns.Max(turn => turn.EndMs).ShouldBeLessThanOrEqualTo(38000);
    }

    [Test]
    public async Task Diarize_WhenFewerSpeakersExpectedThanFound_ShouldJoinDownToThatMany()
    {
        var turns = await Diarize(Clip("two-voices.mp3"), expectedSpeakers: 1);

        turns.Select(turn => turn.Cluster).Distinct().Count().ShouldBe(1);
    }

    // A count is a cut of the joined speakers (C2): it never splits one voice, so more than were found gives what was found.
    [Test]
    public async Task Diarize_WhenMoreSpeakersExpectedThanFound_ShouldKeepWhatWasFound()
    {
        var turns = await Diarize(Clip("two-voices.mp3"), expectedSpeakers: 3);

        turns.Select(turn => turn.Cluster).Distinct().Count().ShouldBe(2);
    }

    [Test]
    public async Task Diarize_WhenOneVoice_ShouldFindOne()
    {
        var turns = await Diarize(Clip("one-voice.mp3"), expectedSpeakers: null);

        turns.Select(turn => turn.Cluster).Distinct().Count().ShouldBe(1);
    }

    [Test]
    public async Task Diarize_WhenFileIsNotAudio_ShouldThrowDiarizationExceptionInWords()
    {
        RequireEngine();
        var path = Path.Combine(Path.GetTempPath(), $"{Guid.NewGuid():N}.txt");
        await File.WriteAllTextAsync(path, "This is a note, not a recording.");
        try
        {
            var error = await Should.ThrowAsync<DiarizationException>(() => Diarize(path, expectedSpeakers: null));

            error.UserMessage.ShouldContain("couldn't be read");
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Test]
    public async Task Diarize_WhenLongerThanTheLimit_ShouldThrowDiarizationExceptionNamingTheLimit()
    {
        RequireEngine();
        var path = Path.Combine(Path.GetTempPath(), $"{Guid.NewGuid():N}.wav");
        await File.WriteAllBytesAsync(path, SilentWav(seconds: 70));
        Environment.SetEnvironmentVariable(FfmpegPcmReader.MAX_MINUTES_SETTING, "1");
        try
        {
            var error = await Should.ThrowAsync<DiarizationException>(() => Diarize(path, expectedSpeakers: null));

            error.UserMessage.ShouldContain("longer than 1 minute,");
        }
        finally
        {
            Environment.SetEnvironmentVariable(FfmpegPcmReader.MAX_MINUTES_SETTING, null);
            File.Delete(path);
        }
    }

    // A named pipe nobody writes to keeps ffmpeg waiting for audio, so the run is certainly inside the decode when it is cancelled.
    [Test]
    // Needs Linux: it makes a pipe with mkfifo and finds ffmpeg through /proc.
    public async Task Diarize_WhenCancelled_ShouldStopAndKillFfmpeg()
    {
        RequireEngine();
        var pipe = Path.Combine(Path.GetTempPath(), $"{Guid.NewGuid():N}.pipe");
        using (var make = Process.Start(new ProcessStartInfo("mkfifo", [pipe])))
        {
            await make!.WaitForExitAsync();
            make.ExitCode.ShouldBe(0);
        }

        using var cancel = new CancellationTokenSource();
        try
        {
            var run = Diarize(pipe, expectedSpeakers: null, cancel.Token);
            SpinWait.SpinUntil(() => FfmpegReading(pipe), TimeSpan.FromSeconds(20)).ShouldBeTrue("ffmpeg never started on the pipe");

            await cancel.CancelAsync();

            await Should.ThrowAsync<OperationCanceledException>(() => run);
            FfmpegReading(pipe).ShouldBeFalse("ffmpeg is still running after the cancel");
        }
        finally
        {
            File.Delete(pipe);
        }
    }

    [Test]
    public async Task Diarize_ShouldReportProgressUpTo100()
    {
        var progress = new RecordedProgress();

        await Diarize(Clip("two-voices.mp3"), expectedSpeakers: null, progress: progress);

        progress.Values.ShouldNotBeEmpty();
        progress.Values[0].ShouldBe(0);
        progress.Values[^1].ShouldBe(100);
        progress.Values.ShouldBe(progress.Values.Order());
        progress.Values.Max().ShouldBeLessThanOrEqualTo(100);
    }

    [Test]
    public async Task Diarize_WithVoices_ShouldGiveOneNormalisedVoicePerSpeaker()
    {
        var diarization = await DiarizeWith(Clip("two-voices.mp3"), expectedSpeakers: null, wantVoices: true);

        diarization.Voices.Keys.Order().ShouldBe(diarization.Turns.Select(turn => turn.Cluster).Distinct().Order());
        foreach (var voice in diarization.Voices.Values)
        {
            voice.Print.Length.ShouldBeGreaterThan(0);
            Math.Sqrt(voice.Print.Sum(x => (double)x * x)).ShouldBe(1.0, 0.001);
            voice.SpeechMs.ShouldBeGreaterThan(0);
        }
    }

    [Test]
    public async Task Diarize_WithoutVoices_ShouldGiveNoVoices()
    {
        var diarization = await DiarizeWith(Clip("two-voices.mp3"), expectedSpeakers: null, wantVoices: false);

        diarization.Turns.ShouldNotBeEmpty();
        diarization.Voices.ShouldBeEmpty();
    }

    [Test]
    public async Task Diarize_TwoVoices_ShouldBeLessAlikeThanTheJoinThreshold()
    {
        var diarization = await DiarizeWith(Clip("two-voices.mp3"), expectedSpeakers: null, wantVoices: true);

        diarization.Voices.Count.ShouldBe(2);
        var (a, b) = (diarization.Voices.Values.First().Print, diarization.Voices.Values.Last().Print);
        var cosine = a.Zip(b, (x, y) => (double)x * y).Sum();
        cosine.ShouldBeLessThan(SpeakerTuning.JOIN_THRESHOLD);
    }

    [Test]
    public void EngineLabel_ShouldNameTheSegmentationModel()
    {
        new SherpaSpeakerDiarizer(engine).EngineLabel.ShouldContain("pyannote-segmentation-3.0");
    }

    private static void RequireEngine()
    {
        EngineRequirements.RequireFfmpeg();
        EngineRequirements.RequireModels(SpeakerModels.Folder);
    }

    private static async Task<IReadOnlyList<SpeakerTurn>> Diarize(
        string path, int? expectedSpeakers, CancellationToken cancellationToken = default, IProgress<int>? progress = null) =>
        (await DiarizeWith(path, expectedSpeakers, wantVoices: false, cancellationToken, progress)).Turns;

    private static Task<Diarization> DiarizeWith(
        string path, int? expectedSpeakers, bool wantVoices, CancellationToken cancellationToken = default, IProgress<int>? progress = null)
    {
        RequireEngine();
        return new SherpaSpeakerDiarizer(engine).DiarizeAsync(path, expectedSpeakers, wantVoices, progress ?? new RecordedProgress(), cancellationToken);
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

    // True when a running process was started with this path on its command line (ffmpeg, given the pipe the test made).
    private static bool FfmpegReading(string path) =>
        Directory.GetDirectories("/proc")
            .Select(directory => Path.Combine(directory, "cmdline"))
            .Select(ReadCommandLine)
            .Any(commandLine => commandLine.Contains(path, StringComparison.Ordinal) && commandLine.Contains("ffmpeg", StringComparison.Ordinal));

    private static string ReadCommandLine(string file)
    {
        try
        {
            return File.ReadAllText(file);
        }
        catch (IOException)
        {
            return string.Empty;
        }
    }

    private static byte[] SilentWav(int seconds)
    {
        const int sampleRate = 16000;
        var dataLength = seconds * sampleRate * 2;
        using var stream = new MemoryStream();
        using var writer = new BinaryWriter(stream, Encoding.ASCII);
        writer.Write("RIFF"u8);
        writer.Write(36 + dataLength);
        writer.Write("WAVEfmt "u8);
        writer.Write(16);
        writer.Write((short)1);
        writer.Write((short)1);
        writer.Write(sampleRate);
        writer.Write(sampleRate * 2);
        writer.Write((short)2);
        writer.Write((short)16);
        writer.Write("data"u8);
        writer.Write(dataLength);
        writer.Write(new byte[dataLength]);
        return stream.ToArray();
    }

    private sealed class RecordedProgress : IProgress<int>
    {
        private readonly List<int> values = [];

        public IReadOnlyList<int> Values => values;

        public void Report(int value) => values.Add(value);
    }
}
