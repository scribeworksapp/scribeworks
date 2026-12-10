using System.Diagnostics;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Speakers.Engine;

// The real enrolment decoder. The size and type checks run before ffmpeg, so they run anywhere; the decoding tests need ffmpeg
// (EngineRequirements): Ignored locally without it, required in CI. They need no model.
[TestFixture]
[NonParallelizable]
public class EnrolmentAudioTests
{
    private readonly EnrolmentAudio audio = new();

    [Test]
    public async Task Read_WhenOver5Mb_ShouldBeBadAudio()
    {
        using var body = new MemoryStream(new byte[EnrolmentAudio.MAX_BYTES + 1]);

        var error = await Should.ThrowAsync<BadRequestException>(() => audio.ReadAsync(body, "audio/wav", CancellationToken.None));

        error.Message.ShouldBe("bad_audio");
    }

    [Test]
    public async Task Read_WhenContentTypeIsNotListed_ShouldBeBadAudio()
    {
        using var body = new MemoryStream(Wav(seconds: 1));

        var error = await Should.ThrowAsync<BadRequestException>(() => audio.ReadAsync(body, "audio/mpeg", CancellationToken.None));

        error.Message.ShouldBe("bad_audio");
    }

    [TestCase("audio/webm;codecs=opus", ".webm")]
    [TestCase("audio/webm; codecs=opus", ".webm")]
    [TestCase("Audio/OGG;codecs=opus", ".ogg")]
    [TestCase("audio/mp4", ".mp4")]
    [TestCase("audio/m4a", ".m4a")]
    [TestCase("audio/wav", ".wav")]
    public void ExtensionOf_ShouldMatchTheMediaTypeAndIgnoreParameters(string contentType, string extension)
    {
        EnrolmentAudio.ExtensionOf(contentType).ShouldBe(extension);
    }

    [TestCase(null)]
    [TestCase("")]
    [TestCase("not a type")]
    [TestCase("audio/webmx")]
    public void ExtensionOf_WhenTheTypeIsUnlistedOrMalformed_ShouldBeBadAudio(string? contentType)
    {
        Should.Throw<BadRequestException>(() => EnrolmentAudio.ExtensionOf(contentType)).Message.ShouldBe("bad_audio");
    }

    [Test]
    public async Task Read_ShouldGive16kMono()
    {
        EngineRequirements.RequireFfmpeg();
        using var body = new MemoryStream(Wav(seconds: 3, rate: 44100, channels: 2));

        var samples = await audio.ReadAsync(body, "audio/wav", CancellationToken.None);

        Math.Abs(samples.Length - 3 * FfmpegPcmReader.SAMPLE_RATE).ShouldBeLessThan(800);
    }

    [Test]
    public async Task Read_OfWebmOpus_ShouldDecode()
    {
        EngineRequirements.RequireFfmpeg();
        var webm = await EncodeAsync("one-voice.mp3", "webm", "-c:a libopus");
        using var body = new MemoryStream(webm);

        var samples = await audio.ReadAsync(body, "audio/webm", CancellationToken.None);

        samples.Length.ShouldBeGreaterThan(15 * FfmpegPcmReader.SAMPLE_RATE);
        samples.Any(x => Math.Abs(x) > 0.01f).ShouldBeTrue("the decoded audio is silent");
    }

    [Test]
    public async Task Read_WithCodecsParameter_ShouldAcceptTheType()
    {
        EngineRequirements.RequireFfmpeg();
        using var body = new MemoryStream(Wav(seconds: 1));

        var samples = await audio.ReadAsync(body, "audio/wav;codecs=1", CancellationToken.None);

        samples.Length.ShouldBeGreaterThan(0);
    }

    [Test]
    public async Task Read_WhenOver60Seconds_ShouldBeBadAudio()
    {
        EngineRequirements.RequireFfmpeg();
        using var body = new MemoryStream(Wav(seconds: 62));

        var error = await Should.ThrowAsync<BadRequestException>(() => audio.ReadAsync(body, "audio/wav", CancellationToken.None));

        error.Message.ShouldBe("bad_audio");
    }

    [Test]
    public async Task Read_WhenNotDecodable_ShouldBeBadAudio()
    {
        EngineRequirements.RequireFfmpeg();
        using var body = new MemoryStream("This is a note, not a recording."u8.ToArray());

        var error = await Should.ThrowAsync<BadRequestException>(() => audio.ReadAsync(body, "audio/webm", CancellationToken.None));

        error.Message.ShouldBe("bad_audio");
    }

    [Test]
    public async Task Read_ShouldDeleteItsTempFile_EvenWhenDecodingFails()
    {
        EngineRequirements.RequireFfmpeg();
        var before = TempFiles();
        using var body = new MemoryStream("This is a note, not a recording."u8.ToArray());

        await Should.ThrowAsync<BadRequestException>(() => audio.ReadAsync(body, "audio/ogg", CancellationToken.None));

        TempFiles().Except(before).ShouldBeEmpty("an enrolment temp file was left behind");
    }

    private static string[] TempFiles() => Directory.GetFiles(Path.GetTempPath(), "scribeworks-enrol-*");

    // A WAV of a quiet tone, 16-bit.
    private static byte[] Wav(int seconds, int rate = 16000, short channels = 1)
    {
        var frames = seconds * rate;
        var data = new byte[frames * channels * 2];
        for (var i = 0; i < frames; i++)
        {
            var value = (short)(Math.Sin(2 * Math.PI * 220 * i / rate) * 3000);
            for (var c = 0; c < channels; c++)
            {
                BitConverter.GetBytes(value).CopyTo(data, (i * channels + c) * 2);
            }
        }

        using var stream = new MemoryStream();
        using var writer = new BinaryWriter(stream);
        writer.Write("RIFF"u8);
        writer.Write(36 + data.Length);
        writer.Write("WAVEfmt "u8);
        writer.Write(16);
        writer.Write((short)1);
        writer.Write(channels);
        writer.Write(rate);
        writer.Write(rate * channels * 2);
        writer.Write((short)(channels * 2));
        writer.Write((short)16);
        writer.Write("data"u8);
        writer.Write(data.Length);
        writer.Write(data);
        return stream.ToArray();
    }

    // Encodes a clip with ffmpeg to an in-memory file of the container, so no binary fixture is kept.
    private static async Task<byte[]> EncodeAsync(string clip, string container, string codecArguments)
    {
        var output = Path.Combine(Path.GetTempPath(), $"scribeworks-test-{Guid.NewGuid():N}.{container}");
        try
        {
            var start = new ProcessStartInfo("ffmpeg") { RedirectStandardError = true, UseShellExecute = false };
            foreach (var argument in new[] { "-v", "error", "-nostdin", "-y", "-i", ClipPath(clip) }
                         .Concat(codecArguments.Split(' ')).Concat(["-ac", "1", "-ar", "48000", output]))
            {
                start.ArgumentList.Add(argument);
            }

            using var process = Process.Start(start)!;
            var errors = await process.StandardError.ReadToEndAsync();
            await process.WaitForExitAsync();
            process.ExitCode.ShouldBe(0, errors);
            return await File.ReadAllBytesAsync(output);
        }
        finally
        {
            File.Delete(output);
        }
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
