using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using SherpaOnnx;

namespace ScribeWorks.WebApi.Tests.Speakers.Engine;

// Proves the three things the diarizer needs are on this machine: the model files, ffmpeg and the native sherpa-onnx library.
[TestFixture]
public class EngineSmokeTests
{
    [Test]
    public void Models_WhenFetched_ShouldExistAndMatchChecksums()
    {
        var folder = SpeakerModels.Folder;
        EngineRequirements.RequireModels(folder);

        foreach (var (checksum, file) in PinnedChecksums())
        {
            using var stream = File.OpenRead(Path.Combine(folder, file));
            Convert.ToHexStringLower(SHA256.HashData(stream)).ShouldBe(checksum, $"{file} does not match its pinned checksum");
        }
    }

    [Test]
    public void Models_WhenMissing_ShouldSayWhichFileAndHowToFetchIt()
    {
        var empty = Directory.CreateTempSubdirectory().FullName;
        try
        {
            var error = Should.Throw<InvalidOperationException>(() => SpeakerModels.RequireFiles(empty));

            error.Message.ShouldContain(Path.Combine(empty, SpeakerModels.SEGMENTATION_FILE));
            error.Message.ShouldContain("fetch-speaker-models.sh");
            error.Message.ShouldContain(SpeakerModels.FOLDER_SETTING);
        }
        finally
        {
            Directory.Delete(empty, recursive: true);
        }
    }

    [Test]
    public void Ffmpeg_WhenRun_ShouldDecodeAWavTo16kMono()
    {
        EngineRequirements.RequireFfmpeg();
        var input = Path.Combine(Path.GetTempPath(), $"{Guid.NewGuid():N}.wav");
        File.WriteAllBytes(input, StereoSineWav(seconds: 1, sampleRate: 44100, hertz: 440));
        try
        {
            var pcm = DecodeTo16kMono(input);

            // One second of 16-bit mono at 16 kHz is 32000 bytes; the resampler may add or drop a few frames.
            pcm.Length.ShouldBeInRange(31000, 33000);
            var samples = new short[pcm.Length / 2];
            Buffer.BlockCopy(pcm, 0, samples, 0, samples.Length * 2);
            samples.Max(sample => Math.Abs((int)sample)).ShouldBeGreaterThan(1000, "the decoded audio is silent");
        }
        finally
        {
            File.Delete(input);
        }
    }

    [Test]
    public void SherpaNative_WhenLoaded_ShouldCreateTheDiarizer()
    {
        EngineRequirements.RequireModels(SpeakerModels.Folder);
        var config = new OfflineSpeakerDiarizationConfig();
        config.Segmentation.Pyannote.Model = SpeakerModels.SegmentationPath;
        config.Embedding.Model = SpeakerModels.EmbeddingPath;

        using var diarizer = new OfflineSpeakerDiarization(config);

        diarizer.SampleRate.ShouldBe(16000);
    }

    private static IEnumerable<(string Checksum, string File)> PinnedChecksums()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory != null && !File.Exists(Path.Combine(directory.FullName, "tools", "speaker-models.sha256")))
        {
            directory = directory.Parent;
        }

        directory.ShouldNotBeNull("src/tools/speaker-models.sha256 was not found above the test output folder");
        return File.ReadAllLines(Path.Combine(directory.FullName, "tools", "speaker-models.sha256"))
            .Where(line => line.Length > 0)
            .Select(line => line.Split("  ", 2))
            .Select(parts => (parts[0], parts[1]))
            .ToArray();
    }

    private static byte[] DecodeTo16kMono(string input)
    {
        using var process = Process.Start(new ProcessStartInfo("ffmpeg", $"-v error -i \"{input}\" -ac 1 -ar 16000 -f s16le -")
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        })!;
        using var output = new MemoryStream();
        process.StandardOutput.BaseStream.CopyTo(output);
        var errors = process.StandardError.ReadToEnd();
        process.WaitForExit();
        process.ExitCode.ShouldBe(0, errors);
        return output.ToArray();
    }

    private static byte[] StereoSineWav(int seconds, int sampleRate, double hertz)
    {
        var frames = seconds * sampleRate;
        using var stream = new MemoryStream();
        using var writer = new BinaryWriter(stream, Encoding.ASCII);
        writer.Write("RIFF"u8);
        writer.Write(36 + frames * 4);
        writer.Write("WAVEfmt "u8);
        writer.Write(16);
        writer.Write((short)1);
        writer.Write((short)2);
        writer.Write(sampleRate);
        writer.Write(sampleRate * 4);
        writer.Write((short)4);
        writer.Write((short)16);
        writer.Write("data"u8);
        writer.Write(frames * 4);
        for (var i = 0; i < frames; i++)
        {
            var sample = (short)(Math.Sin(2 * Math.PI * hertz * i / sampleRate) * 16000);
            writer.Write(sample);
            writer.Write(sample);
        }

        return stream.ToArray();
    }
}
