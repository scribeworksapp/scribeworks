using System.Diagnostics;
using System.Text.RegularExpressions;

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

    // Reads one stretch of the audio, found with an ffmpeg seek so the rest is never decoded. It is shorter than lengthMs at the end
    // of the audio and empty past it. The caller applies the longest-length limit, by not asking for a stretch past it.
    public static async Task<float[]> ReadAsync(string audioPath, int offsetMs, int lengthMs, CancellationToken cancellationToken)
    {
        var pcmPath = Path.Combine(Path.GetTempPath(), $"scribeworks-{Guid.NewGuid():N}.pcm");
        try
        {
            await DecodeAsync(audioPath, pcmPath, Seconds(offsetMs), Seconds(lengthMs), cancellationToken);
            return ToSamples(pcmPath);
        }
        finally
        {
            File.Delete(pcmPath);
        }
    }

    // The length ffmpeg reports for the file, or null when it doesn't know (a stream, or a file that isn't audio).
    public static async Task<int?> DurationMsAsync(string audioPath, CancellationToken cancellationToken)
    {
        var start = new ProcessStartInfo(FindFfmpeg()) { RedirectStandardError = true, RedirectStandardInput = true, UseShellExecute = false };
        foreach (var argument in new[] { "-nostdin", "-i", audioPath })
        {
            start.ArgumentList.Add(argument);
        }

        using var process = Process.Start(start)!;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(TimeSpan.FromMinutes(1));
        try
        {
            var report = await process.StandardError.ReadToEndAsync(timeout.Token);
            await process.WaitForExitAsync(timeout.Token);
            var match = Regex.Match(report, @"Duration: (\d+):(\d\d):(\d\d(?:\.\d+)?)", RegexOptions.None, TimeSpan.FromSeconds(1));
            return match.Success
                ? (int)Math.Round(((int.Parse(match.Groups[1].Value) * 60 + int.Parse(match.Groups[2].Value)) * 60
                                   + double.Parse(match.Groups[3].Value, System.Globalization.CultureInfo.InvariantCulture)) * 1000)
                : null;
        }
        catch (OperationCanceledException)
        {
            process.Kill(entireProcessTree: true);
            await process.WaitForExitAsync(CancellationToken.None);
            cancellationToken.ThrowIfCancellationRequested();
            return null;
        }
    }

    private static string Seconds(int milliseconds) => (milliseconds / 1000.0).ToString("0.###", System.Globalization.CultureInfo.InvariantCulture);

    private static async Task DecodeAsync(string audioPath, string pcmPath, string? offset, string length, CancellationToken cancellationToken)
    {
        var start = new ProcessStartInfo(FindFfmpeg())
        {
            RedirectStandardError = true,
            RedirectStandardInput = true,
            UseShellExecute = false,
        };
        // Decode one second past the limit, enough to tell that the file is too long without decoding all of it.
        var arguments = new List<string> { "-v", "error", "-nostdin", "-y" };
        if (offset != null)
        {
            arguments.AddRange(["-ss", offset]);
        }

        arguments.AddRange(["-i", audioPath, "-vn", "-ac", "1", "-ar", SAMPLE_RATE.ToString(), "-t", length, "-f", "s16le", pcmPath]);
        foreach (var argument in arguments)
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

    private static float[] ToSamples(string pcmPath)
    {
        var sampleCount = (int)(new FileInfo(pcmPath).Length / 2);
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
