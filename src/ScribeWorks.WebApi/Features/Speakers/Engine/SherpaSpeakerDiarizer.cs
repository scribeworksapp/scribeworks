using Agoda.IoC.Core;
using SherpaOnnx;

namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// Finds speakers with sherpa-onnx, in windows (D21): the audio is cut into 10 minute windows, pyannote segmentation 3.0 and the
// embedding model find the speakers of each window, a CAM++ centroid stands for each window speaker, and SpeakerJoin joins the
// centroids across windows. Memory stays at one window whatever the length. The embeddings stay inside this class; only turns
// come out (K4, D10). Turn clusters are the joined speaker numbers, 1-based by first turn (D25).
[RegisterSingleton(For = typeof(ISpeakerDiarizer))]
public class SherpaSpeakerDiarizer : ISpeakerDiarizer
{
    private const string ENGINE_LABEL = "pyannote-segmentation-3.0";
    private const int DECODE_SHARE = 10;

    // A window speaker's centroid is the mean embedding of up to this many of its longest turns (the phone does the same).
    private const int CENTROID_TURNS = 20;

    // The native diarizer and extractor are created on first use, once, and one run happens at a time.
    private readonly SemaphoreSlim oneRunAtATime = new(1, 1);
    private OfflineSpeakerDiarization? native;
    private SpeakerEmbeddingExtractor? extractor;

    public string EngineLabel => ENGINE_LABEL;

    public async Task<IReadOnlyList<SpeakerTurn>> DiarizeAsync(
        string audioPath, int? expectedSpeakers, IProgress<int> progress, CancellationToken cancellationToken)
    {
        await oneRunAtATime.WaitAsync(cancellationToken);
        try
        {
            progress.Report(0);
            var totalMs = await FfmpegPcmReader.DurationMsAsync(audioPath, cancellationToken);
            progress.Report(DECODE_SHARE);
            var windows = await FindWindows(audioPath, totalMs, progress, cancellationToken);
            var joined = SpeakerJoin.Join(windows, SpeakerJoin.JoinOptions.Default(expectedSpeakers is > 0 ? expectedSpeakers : null));
            cancellationToken.ThrowIfCancellationRequested();
            progress.Report(100);
            return joined.Turns.Select(turn => new SpeakerTurn(turn.StartMs, turn.EndMs, turn.Speaker)).ToArray();
        }
        finally
        {
            oneRunAtATime.Release();
        }
    }

    private async Task<List<SpeakerJoin.WindowResult>> FindWindows(
        string audioPath, int? totalMs, IProgress<int> progress, CancellationToken cancellationToken)
    {
        var maxMs = FfmpegPcmReader.MaxMinutes * 60_000;
        var windows = new List<SpeakerJoin.WindowResult>();
        var reported = DECODE_SHARE;
        var index = 0;
        while (true)
        {
            var offsetMs = index * SpeakerTuning.WINDOW_MS;
            // Read one second past the limit, enough to tell that the file is too long without reading all of it.
            var samples = await FfmpegPcmReader.ReadAsync(audioPath, offsetMs, Math.Min(SpeakerTuning.WINDOW_MS, maxMs + 1000 - offsetMs), cancellationToken);
            if (samples.Length == 0)
            {
                if (index == 0)
                {
                    throw new DiarizationException("The audio has no sound in it, so speakers weren't found.");
                }

                break;
            }

            if (offsetMs + (long)samples.Length * 1000 / FfmpegPcmReader.SAMPLE_RATE > maxMs)
            {
                var minutes = FfmpegPcmReader.MaxMinutes;
                throw new DiarizationException($"The audio is longer than {minutes} {(minutes == 1 ? "minute" : "minutes")}, the longest the server looks for speakers in.");
            }

            // The windows' share of the progress is split by the length when it is known, else by what has been seen so far.
            var windowCount = totalMs is > 0 ? (int)Math.Ceiling((double)totalMs.Value / SpeakerTuning.WINDOW_MS) : index + 2;
            var window = await Task.Run(
                () => FindWindow(samples, index, offsetMs, fraction =>
                {
                    var done = DECODE_SHARE + (int)((100 - DECODE_SHARE) * 0.99 * (index + fraction) / Math.Max(windowCount, index + 1));
                    reported = Math.Max(reported, done);
                    progress.Report(reported);
                }, cancellationToken),
                CancellationToken.None);
            cancellationToken.ThrowIfCancellationRequested();
            windows.Add(window);
            if (samples.Length < (long)SpeakerTuning.WINDOW_MS * FfmpegPcmReader.SAMPLE_RATE / 1000)
            {
                break;
            }

            index++;
        }

        return windows;
    }

    private SpeakerJoin.WindowResult FindWindow(float[] samples, int index, int offsetMs, Action<double> windowProgress, CancellationToken cancellationToken)
    {
        // A sliver under a second can't be segmented.
        if (samples.Length < FfmpegPcmReader.SAMPLE_RATE)
        {
            return new SpeakerJoin.WindowResult(index, [], []);
        }

        var diarizer = Native();
        var config = Config();
        // Each window clusters on its own with no count; the People count applies when the windows are joined.
        config.Clustering.NumClusters = -1;
        diarizer.SetConfig(config);
        var callback = new OfflineSpeakerDiarizationProgressCallback((processed, total, _) =>
        {
            windowProgress((double)processed / Math.Max(total, 1));
            return cancellationToken.IsCancellationRequested ? 1 : 0;
        });
        var segments = diarizer.ProcessWithCallback(samples, callback, IntPtr.Zero);
        cancellationToken.ThrowIfCancellationRequested();

        var turns = segments
            .OrderBy(segment => segment.Start)
            .Select(segment => (Start: (int)Math.Round(segment.Start * 1000), End: (int)Math.Round(segment.End * 1000), segment.Speaker))
            .ToList();
        var speakers = turns
            .GroupBy(turn => turn.Speaker)
            .Select(group =>
            {
                var centroid = Centroid(samples, group.Select(turn => (turn.Start, turn.End)).ToList(), cancellationToken);
                return new SpeakerJoin.WindowSpeaker(group.Key, centroid.Length == 0 ? null : centroid, group.Sum(turn => turn.End - turn.Start));
            })
            .ToList();
        return new SpeakerJoin.WindowResult(
            index, turns.Select(turn => new SpeakerJoin.WindowTurn(offsetMs + turn.Start, offsetMs + turn.End, turn.Speaker)).ToList(), speakers);
    }

    // The L2-normalised mean of the embeddings of up to CENTROID_TURNS of the speaker's longest turns of at least MIN_PIECE_MS;
    // empty when it has no such turn.
    private double[] Centroid(float[] samples, List<(int Start, int End)> turns, CancellationToken cancellationToken)
    {
        var longest = turns
            .Where(turn => turn.End - turn.Start >= SpeakerTuning.MIN_PIECE_MS)
            .OrderByDescending(turn => turn.End - turn.Start)
            .Take(CENTROID_TURNS)
            .ToList();
        if (longest.Count == 0)
        {
            return [];
        }

        var embedder = Extractor();
        var sum = Array.Empty<double>();
        foreach (var (start, end) in longest)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var from = Math.Clamp((int)((long)start * FfmpegPcmReader.SAMPLE_RATE / 1000), 0, samples.Length);
            var to = Math.Clamp((int)((long)end * FfmpegPcmReader.SAMPLE_RATE / 1000), from, samples.Length);
            using var stream = embedder.CreateStream();
            stream.AcceptWaveform(FfmpegPcmReader.SAMPLE_RATE, samples[from..to]);
            stream.InputFinished();
            var embedding = embedder.Compute(stream);
            if (sum.Length == 0)
            {
                sum = new double[embedding.Length];
            }

            for (var d = 0; d < embedding.Length; d++)
            {
                sum[d] += embedding[d];
            }
        }

        var norm = Math.Sqrt(sum.Sum(x => x * x));
        return norm == 0 ? sum : sum.Select(x => x / norm).ToArray();
    }

    private OfflineSpeakerDiarization Native()
    {
        if (native != null)
        {
            return native;
        }

        SpeakerModels.RequireFiles();
        native = new OfflineSpeakerDiarization(Config());
        return native;
    }

    private SpeakerEmbeddingExtractor Extractor()
    {
        if (extractor != null)
        {
            return extractor;
        }

        SpeakerModels.RequireFiles();
        var config = new SpeakerEmbeddingExtractorConfig { Model = SpeakerModels.EmbeddingPath, NumThreads = 1 };
        extractor = new SpeakerEmbeddingExtractor(config);
        return extractor;
    }

    private static OfflineSpeakerDiarizationConfig Config()
    {
        var config = new OfflineSpeakerDiarizationConfig();
        config.Segmentation.Pyannote.Model = SpeakerModels.SegmentationPath;
        config.Embedding.Model = SpeakerModels.EmbeddingPath;
        return config;
    }
}
