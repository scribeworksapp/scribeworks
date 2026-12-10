using Agoda.IoC.Core;
using SherpaOnnx;

namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// The one owner of the native sherpa-onnx objects: one pyannote diarizer, one CAM++ extractor and one gate. Nothing else creates
// a native object. The gate is taken per native call (one window's segmentation, one embed), never for a whole run, so work for
// another caller waits at most one call. The gate is a SemaphoreSlim and is not re-entrant: no method here takes it while
// another method of this class holds it, and nothing holds it while waiting on ffmpeg or the database. The native objects are
// created on first use, so a server that never looks for speakers loads nothing.
[RegisterSingleton]
public sealed class SherpaEngine : IDisposable
{
    // A window speaker's centroid is the mean embedding of up to this many of its longest turns (the phone does the same).
    private const int CENTROID_TURNS = 20;

    private readonly SemaphoreSlim gate = new(1, 1);
    private readonly object creation = new();
    private OfflineSpeakerDiarization? native;
    private SpeakerEmbeddingExtractor? extractor;

    // The length of an embedding.
    public int Dim => Extractor().Dim;

    // The raw pyannote segments of the samples, ordered by start, in milliseconds. Cluster is the segmenter's local speaker.
    // The progress is 0 to 1 within this call.
    public async Task<IReadOnlyList<SpeakerTurn>> SegmentAsync(float[] samples16k, Action<double>? progress, CancellationToken ct)
    {
        await gate.WaitAsync(ct);
        try
        {
            return await Task.Run(() => RunSegmentation(samples16k, progress, ct), ct);
        }
        finally
        {
            gate.Release();
        }
    }

    // One embedding of the samples, as the extractor makes it (not normalised).
    public async Task<float[]> EmbedAsync(float[] samples16k, CancellationToken ct)
    {
        await gate.WaitAsync(ct);
        try
        {
            return await Task.Run(() => RunExtractor(samples16k), ct);
        }
        finally
        {
            gate.Release();
        }
    }

    // The L2-normalised mean of the embeddings of up to 20 of the turns' longest stretches of at least MIN_PIECE_MS; empty when
    // there is no such stretch. Each embed takes the gate by itself, so the gate is free between them.
    public async Task<double[]> CentroidAsync(float[] samples16k, IReadOnlyList<(int Start, int End)> turns, CancellationToken ct)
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

        var sum = Array.Empty<double>();
        foreach (var (start, end) in longest)
        {
            ct.ThrowIfCancellationRequested();
            var from = Math.Clamp((int)((long)start * FfmpegPcmReader.SAMPLE_RATE / 1000), 0, samples16k.Length);
            var to = Math.Clamp((int)((long)end * FfmpegPcmReader.SAMPLE_RATE / 1000), from, samples16k.Length);
            var embedding = await EmbedAsync(samples16k[from..to], ct);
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

    public void Dispose()
    {
        native?.Dispose();
        extractor?.Dispose();
        gate.Dispose();
    }

    private IReadOnlyList<SpeakerTurn> RunSegmentation(float[] samples, Action<double>? progress, CancellationToken ct)
    {
        var diarizer = Native();
        var config = Config();
        // Each call clusters on its own with no count; a caller that wants a People count applies it when it joins.
        config.Clustering.NumClusters = -1;
        diarizer.SetConfig(config);
        var callback = new OfflineSpeakerDiarizationProgressCallback((processed, total, _) =>
        {
            progress?.Invoke((double)processed / Math.Max(total, 1));
            return ct.IsCancellationRequested ? 1 : 0;
        });
        var segments = diarizer.ProcessWithCallback(samples, callback, IntPtr.Zero);
        ct.ThrowIfCancellationRequested();
        return segments
            .OrderBy(segment => segment.Start)
            .Select(segment => new SpeakerTurn((int)Math.Round(segment.Start * 1000), (int)Math.Round(segment.End * 1000), segment.Speaker))
            .ToList();
    }

    private float[] RunExtractor(float[] samples)
    {
        var embedder = Extractor();
        using var stream = embedder.CreateStream();
        stream.AcceptWaveform(FfmpegPcmReader.SAMPLE_RATE, samples);
        stream.InputFinished();
        return embedder.Compute(stream);
    }

    private OfflineSpeakerDiarization Native()
    {
        lock (creation)
        {
            if (native != null)
            {
                return native;
            }

            SpeakerModels.RequireFiles();
            native = new OfflineSpeakerDiarization(Config());
            return native;
        }
    }

    private SpeakerEmbeddingExtractor Extractor()
    {
        lock (creation)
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
    }

    private static OfflineSpeakerDiarizationConfig Config()
    {
        var config = new OfflineSpeakerDiarizationConfig();
        config.Segmentation.Pyannote.Model = SpeakerModels.SegmentationPath;
        config.Embedding.Model = SpeakerModels.EmbeddingPath;
        return config;
    }
}
