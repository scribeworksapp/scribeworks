using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.Transcription.Cutting;
using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Run;

// The phone's transcribing loop (sherpaTranscriber.ts) on the server: the audio is read in windows, cut into phrases, each phrase is
// decoded on one session and the results go through the after-decode rules. Only one window of samples is held at a time.
[RegisterSingleton(For = typeof(IFileTranscription))]
public sealed class FileTranscription(
    ISpeechTranscribers transcribers,
    IPhraseSegmenters segmenters,
    IPhraseRules rules,
    IAfterDecodes afterDecodes,
    TimeProvider clock) : IFileTranscription
{
    public const int WINDOW_MS = 30_000;
    private const string UNKNOWN_LANGUAGE = "und";

    public async Task<FileTranscript> RunAsync(string audioPath, SpeechModelRef model, IReadOnlyList<LanguageSpanInput>? languages, IProgress<int> progress, CancellationToken cancellationToken)
    {
        var started = clock.GetTimestamp();
        var spans = (languages ?? []).OrderBy(span => span.FromMs).ToList();
        var durationMs = await GuardAsync(() => FfmpegPcmReader.DurationMsAsync(audioPath, cancellationToken));

        await using var session = await transcribers.OpenAsync(model, cancellationToken);
        var lines = new List<SegmentLine>();
        var queue = new Queue<Phrase>();
        var after = afterDecodes.Create(lines.Add);
        var segmenter = segmenters.Create(0, queue.Enqueue);
        var lastPercent = 0;

        async Task DrainAsync()
        {
            while (queue.TryDequeue(out var phrase))
            {
                cancellationToken.ThrowIfCancellationRequested();
                var codes = CodesAt(spans, phrase.StartMs);
                var gain = rules.Gain(phrase.Samples);
                var text = await rules.DecodeWithRetryAsync(
                    samples => session.TranscribeAsync(samples, codes, cancellationToken), phrase.Samples, gain, model.ModelId);
                if (!string.IsNullOrEmpty(text.Text))
                {
                    after.Push(new DecodedLine(new SegmentLine(phrase.StartMs, phrase.EndMs, text.Text, text.Language), rules.LevelDb(phrase.Samples)));
                }

                if (durationMs is > 0)
                {
                    lastPercent = Math.Max(lastPercent, (int)Math.Min(99, phrase.EndMs * 100L / durationMs.Value));
                    progress.Report(lastPercent);
                }
            }
        }

        var windowSamples = WINDOW_MS * PhraseSegmenters.SAMPLE_RATE / 1000;
        var offsetMs = 0;
        var more = true;
        while (more)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var window = await GuardAsync(() => FfmpegPcmReader.ReadAsync(audioPath, offsetMs, WINDOW_MS, cancellationToken));
            offsetMs += WINDOW_MS;
            // A short window is the end of the audio, unless the file is longer than that: then a stretch of it is damaged or missing.
            // The rest is still read, and silence fills the hole so later lines keep their times.
            more = window.Length >= windowSamples || offsetMs < durationMs;
            if (more && window.Length < windowSamples)
            {
                Array.Resize(ref window, windowSamples);
            }

            segmenter.Push(window);
            await DrainAsync();
        }

        segmenter.Flush();
        await DrainAsync();
        after.Flush();
        cancellationToken.ThrowIfCancellationRequested();
        progress.Report(100);

        return new FileTranscript(lines, MainLanguage(lines, spans), session.EngineLabel, session.Usage, (long)clock.GetElapsedTime(started).TotalMilliseconds);
    }

    // The codes in force at ms; a boundary belongs to the later span.
    private static IReadOnlyList<string> CodesAt(List<LanguageSpanInput> spans, int ms)
    {
        IReadOnlyList<string> codes = [];
        foreach (var span in spans)
        {
            if (span.FromMs > ms)
            {
                break;
            }

            codes = span.Codes;
        }

        return codes;
    }

    // The language with the most speech; the first one heard wins a tie. A recording with no speech gets the first language it was
    // told to expect.
    private static string MainLanguage(List<SegmentLine> lines, List<LanguageSpanInput> spans)
    {
        var spoken = new Dictionary<string, long>();
        foreach (var line in lines.Where(line => !string.IsNullOrEmpty(line.Language)))
        {
            spoken[line.Language!] = spoken.GetValueOrDefault(line.Language!) + (line.EndMs - line.StartMs);
        }

        return spoken.Count > 0
            ? spoken.MaxBy(pair => pair.Value).Key
            : spans.SelectMany(span => span.Codes).FirstOrDefault() ?? UNKNOWN_LANGUAGE;
    }

    // ffmpeg's errors are worded for the speaker finder; here they become a transcription failure with neutral words.
    private static async Task<T> GuardAsync<T>(Func<Task<T>> read)
    {
        try
        {
            return await read();
        }
        catch (DiarizationException)
        {
            throw new TranscriptionFailedException("The audio couldn't be read. The file may be damaged or not audio.", retryable: false);
        }
    }
}
