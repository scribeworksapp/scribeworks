using System.Diagnostics;

namespace ScribeWorks.WebApi.Tests.Transcription.Run;

// A generated 16 kHz mono WAV in the temp folder: a faint hiss with a louder hiss burst every ten seconds, starting at the given
// second. Nothing recorded by anyone.
internal sealed class SpokenAudioFile : IDisposable
{
    public const int BURST_MS = 4000;
    public const int EVERY_MS = 10_000;
    private const int RATE = 16000;

    public SpokenAudioFile(int totalSeconds, int firstBurstSecond)
    {
        Path = System.IO.Path.Combine(System.IO.Path.GetTempPath(), $"scribeworks-test-{Guid.NewGuid():N}.wav");
        TotalMs = totalSeconds * 1000;
        FirstBurstMs = firstBurstSecond * 1000;
        var samples = new short[totalSeconds * RATE];
        var state = 12345u;
        for (var i = 0; i < samples.Length; i++)
        {
            state = state * 1664525 + 1013904223;
            var noise = (state / 4294967295.0) * 2 - 1;
            var ms = i * 1000L / RATE;
            var inBurst = ms >= FirstBurstMs && (ms - FirstBurstMs) % EVERY_MS < BURST_MS;
            samples[i] = (short)(noise * (inBurst ? 0.3 : 0.002) * short.MaxValue);
        }

        using var stream = File.Create(Path);
        using var writer = new BinaryWriter(stream);
        var bytes = samples.Length * 2;
        writer.Write("RIFF"u8);
        writer.Write(36 + bytes);
        writer.Write("WAVEfmt "u8);
        writer.Write(16);
        writer.Write((short)1);
        writer.Write((short)1);
        writer.Write(RATE);
        writer.Write(RATE * 2);
        writer.Write((short)2);
        writer.Write((short)16);
        writer.Write("data"u8);
        writer.Write(bytes);
        foreach (var sample in samples)
        {
            writer.Write(sample);
        }
    }

    public string Path { get; }

    public int TotalMs { get; }

    public int FirstBurstMs { get; }

    // Where burst n starts and ends, in ms; the last one is cut by the end of the file.
    public (int Start, int End) Burst(int n) => (FirstBurstMs + n * EVERY_MS, Math.Min(TotalMs, FirstBurstMs + n * EVERY_MS + BURST_MS));

    public int BurstCount => (TotalMs - FirstBurstMs + EVERY_MS - 1) / EVERY_MS;

    // A copy with a stretch cut out but the times of the rest kept, as a file with a damaged part reads.
    public async Task<string> WithoutAsync(int fromSecond, int toSecond)
    {
        var copy = System.IO.Path.ChangeExtension(Path, $".without-{fromSecond}.mkv");
        using var ffmpeg = Process.Start(new ProcessStartInfo("ffmpeg", ["-v", "error", "-nostdin", "-y", "-i", Path, "-af", $"aselect='not(between(t,{fromSecond},{toSecond}))'", "-c:a", "pcm_s16le", copy]))!;
        await ffmpeg.WaitForExitAsync();
        ffmpeg.ExitCode.ShouldBe(0);
        return copy;
    }

    public void Dispose() => File.Delete(Path);
}
