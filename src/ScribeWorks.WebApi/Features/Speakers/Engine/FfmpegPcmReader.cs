using System.Diagnostics;

namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// Decodes any audio file ffmpeg understands to 16 kHz mono samples, the one format the speaker engine takes. ffmpeg runs as a
// child process with an argument list, writes raw 16-bit PCM to a temp file that is always deleted, and is killed when the
// caller cancels or it runs too long.
public static class FfmpegPcmReader
{
    public const int SAMPLE_RATE = 16000;
    public const string MAX_MINUTES_SETTING = "SCRIBEWORKS_SPEAKERS_MAX_MINUTES";
    public const int DEFAULT_MAX_MINUTES = 240;
    private static readonly TimeSpan decodeTimeout = TimeSpan.FromMinutes(15);

    // Read each time it is asked for, so an operator or a test can change it without a restart.
    public static int MaxMinutes =>
        int.TryParse(Environment.GetEnvironmentVariable(MAX_MINUTES_SETTING), out var minutes) && minutes > 0 ? minutes : DEFAULT_MAX_MINUTES;

    public static async Task<float[]> ReadAsync(string audioPath, CancellationToken cancellationToken)
    {
        var maxMinutes = MaxMinutes;
        var pcmPath = Path.Combine(Path.GetTempPath(), $"scribeworks-{Guid.NewGuid():N}.pcm");
        try
        {
            await DecodeAsync(audioPath, pcmPath, maxMinutes, cancellationToken);
            return ToSamples(pcmPath, maxMinutes);
        }
        finally
        {
            File.Delete(pcmPath);
        }
    }

    private static async Task DecodeAsync(string audioPath, string pcmPath, int maxMinutes, CancellationToken cancellationToken)
    {
        var start = new ProcessStartInfo(FindFfmpeg())
        {
            RedirectStandardError = true,
            RedirectStandardInput = true,
            UseShellExecute = false,
        };
        // Decode one second past the limit, enough to tell that the file is too long without decoding all of it.
        foreach (var argument in new[]
                 {
                     "-v", "error", "-nostdin", "-y", "-i", audioPath, "-vn", "-ac", "1", "-ar", SAMPLE_RATE.ToString(),
                     "-t", (maxMinutes * 60 + 1).ToString(), "-f", "s16le", pcmPath,
                 })
        {
            start.ArgumentList.Add(argument);
        }

        using (var process = Process.Start(start)!)
        {
            var errors = DrainAsync(process.StandardError);
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeout.CancelAfter(decodeTimeout);
            try
            {
                await process.WaitForExitAsync(timeout.Token);
            }
            catch (OperationCanceledException)
            {
                process.Kill(entireProcessTree: true);
                await process.WaitForExitAsync(CancellationToken.None);
                cancellationToken.ThrowIfCancellationRequested();
                throw new DiarizationException("Reading the audio took too long, so speakers weren't found.");
            }

            await errors;
            if (process.ExitCode != 0)
            {
                throw new DiarizationException("The audio couldn't be read, so speakers weren't found. The file may be damaged or not audio.");
            }
        }
    }

    // The full path of ffmpeg, looked up on the PATH, so the command that runs is the one an operator installed.
    private static string FindFfmpeg()
    {
        var folders = (Environment.GetEnvironmentVariable("PATH") ?? string.Empty).Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries);
        var found = folders
            .SelectMany(folder => new[] { "ffmpeg", "ffmpeg.exe" }.Select(name => Path.Combine(folder, name)))
            .FirstOrDefault(File.Exists);
        return found ?? throw new DiarizationException("Speakers can't be found because ffmpeg isn't installed on the server.");
    }

    private static float[] ToSamples(string pcmPath, int maxMinutes)
    {
        var length = new FileInfo(pcmPath).Length;
        var sampleCount = (int)(length / 2);
        if (sampleCount == 0)
        {
            throw new DiarizationException("The audio has no sound in it, so speakers weren't found.");
        }

        if (sampleCount > (long)maxMinutes * 60 * SAMPLE_RATE)
        {
            throw new DiarizationException($"The audio is longer than {maxMinutes} {(maxMinutes == 1 ? "minute" : "minutes")}, the longest the server looks for speakers in.");
        }

        var samples = new float[sampleCount];
        using var stream = File.OpenRead(pcmPath);
        var chunk = new byte[64 * 1024];
        var done = 0;
        while (done < sampleCount)
        {
            var wanted = Math.Min(chunk.Length, (sampleCount - done) * 2);
            stream.ReadExactly(chunk, 0, wanted);
            for (var i = 0; i < wanted / 2; i++)
            {
                samples[done + i] = BitConverter.ToInt16(chunk, i * 2) / 32768f;
            }

            done += wanted / 2;
        }

        return samples;
    }

    // Reads ffmpeg's messages to the end so the process never blocks on a full pipe. They are not kept: the exit code says
    // whether it worked, and the person is told in words.
    private static Task DrainAsync(StreamReader reader) => reader.BaseStream.CopyToAsync(Stream.Null);
}
