using Agoda.IoC.Core;
using SherpaOnnx;

namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// Finds speakers with sherpa-onnx: pyannote segmentation 3.0 cuts the audio into stretches of one voice and a speaker-embedding
// model groups the stretches by voice. The embeddings stay inside the native library; only turns come out (K4, D10).
// Thresholds are the example's defaults (clustering threshold 0.5, no count given). Tune them with real recordings.
[RegisterSingleton(For = typeof(ISpeakerDiarizer))]
public class SherpaSpeakerDiarizer : ISpeakerDiarizer
{
    private const string ENGINE_LABEL = "pyannote-segmentation-3.0";
    private const int DECODE_SHARE = 10;

    // The native diarizer is created on first use, once, and one run happens at a time.
    private readonly SemaphoreSlim oneRunAtATime = new(1, 1);
    private OfflineSpeakerDiarization? native;

    public string EngineLabel => ENGINE_LABEL;

    public async Task<IReadOnlyList<SpeakerTurn>> DiarizeAsync(
        string audioPath, int? expectedSpeakers, IProgress<int> progress, CancellationToken cancellationToken)
    {
        await oneRunAtATime.WaitAsync(cancellationToken);
        try
        {
            progress.Report(0);
            var samples = await FfmpegPcmReader.ReadAsync(audioPath, cancellationToken);
            progress.Report(DECODE_SHARE);
            var turns = await Task.Run(() => Find(samples, expectedSpeakers, progress, cancellationToken), CancellationToken.None);
            cancellationToken.ThrowIfCancellationRequested();
            progress.Report(100);
            return turns;
        }
        finally
        {
            oneRunAtATime.Release();
        }
    }

    private IReadOnlyList<SpeakerTurn> Find(float[] samples, int? expectedSpeakers, IProgress<int> progress, CancellationToken cancellationToken)
    {
        var diarizer = Native();
        var config = Config();
        config.Clustering.NumClusters = expectedSpeakers is > 0 ? expectedSpeakers.Value : -1;
        diarizer.SetConfig(config);

        var callback = new OfflineSpeakerDiarizationProgressCallback((processed, total, _) =>
        {
            progress.Report(DECODE_SHARE + (int)((100 - DECODE_SHARE) * 0.99 * processed / Math.Max(total, 1)));
            return cancellationToken.IsCancellationRequested ? 1 : 0;
        });
        var segments = diarizer.ProcessWithCallback(samples, callback, IntPtr.Zero);
        cancellationToken.ThrowIfCancellationRequested();

        return segments
            .OrderBy(segment => segment.Start)
            .Select(segment => new SpeakerTurn((int)Math.Round(segment.Start * 1000), (int)Math.Round(segment.End * 1000), segment.Speaker))
            .ToArray();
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

    private static OfflineSpeakerDiarizationConfig Config()
    {
        var config = new OfflineSpeakerDiarizationConfig();
        config.Segmentation.Pyannote.Model = SpeakerModels.SegmentationPath;
        config.Embedding.Model = SpeakerModels.EmbeddingPath;
        return config;
    }
}
