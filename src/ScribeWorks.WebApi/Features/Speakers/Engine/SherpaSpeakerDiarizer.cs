using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// Finds speakers with sherpa-onnx, in windows (D21): the audio is cut into 10 minute windows, pyannote segmentation 3.0 and the
// embedding model find the speakers of each window, a CAM++ centroid stands for each window speaker, and SpeakerJoin joins the
// centroids across windows. Memory stays at one window whatever the length. Every native call goes through SherpaEngine, one
// window or one embed at a time. Turns always come out; when asked, so does one voice per speaker, made from the window
// centroids in memory for this run only and for matching the owner's profile and the prints of colleagues who signed for shared matching (D15). Turn clusters are the joined speaker
// numbers, 1-based by first turn (D25).
[RegisterSingleton(For = typeof(ISpeakerDiarizer))]
public class SherpaSpeakerDiarizer : ISpeakerDiarizer
{
    private const string ENGINE_LABEL = "pyannote-segmentation-3.0";
    private const int DECODE_SHARE = 10;

    private readonly SherpaEngine engine;

    public SherpaSpeakerDiarizer(SherpaEngine engine)
    {
        this.engine = engine;
    }

    public string EngineLabel => ENGINE_LABEL;

    public async Task<Diarization> DiarizeAsync(
        string audioPath, int? expectedSpeakers, bool wantVoices, IProgress<int> progress, CancellationToken cancellationToken)
    {
        progress.Report(0);
        var totalMs = await FfmpegPcmReader.DurationMsAsync(audioPath, cancellationToken);
        progress.Report(DECODE_SHARE);
        var windows = await FindWindows(audioPath, totalMs, progress, cancellationToken);
        var joined = SpeakerJoin.Join(windows, SpeakerJoin.JoinOptions.Default(expectedSpeakers is > 0 ? expectedSpeakers : null));
        cancellationToken.ThrowIfCancellationRequested();
        progress.Report(100);
        var turns = joined.Turns.Select(turn => new SpeakerTurn(turn.StartMs, turn.EndMs, turn.Speaker)).ToArray();
        return new Diarization(turns, wantVoices ? ClusterVoices.From(windows, joined.SpeakerOf) : new Dictionary<int, ClusterVoice>());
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
            var window = await FindWindow(samples, index, offsetMs, fraction =>
            {
                var done = DECODE_SHARE + (int)((100 - DECODE_SHARE) * 0.99 * (index + fraction) / Math.Max(windowCount, index + 1));
                reported = Math.Max(reported, done);
                progress.Report(reported);
            }, cancellationToken);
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

    private async Task<SpeakerJoin.WindowResult> FindWindow(float[] samples, int index, int offsetMs, Action<double> windowProgress, CancellationToken cancellationToken)
    {
        // A sliver under a second can't be segmented.
        if (samples.Length < FfmpegPcmReader.SAMPLE_RATE)
        {
            return new SpeakerJoin.WindowResult(index, [], []);
        }

        var turns = await engine.SegmentAsync(samples, windowProgress, cancellationToken);
        var speakers = new List<SpeakerJoin.WindowSpeaker>();
        foreach (var group in turns.GroupBy(turn => turn.Cluster))
        {
            var centroid = await engine.CentroidAsync(samples, group.Select(turn => (turn.StartMs, turn.EndMs)).ToList(), cancellationToken);
            speakers.Add(new SpeakerJoin.WindowSpeaker(group.Key, centroid.Length == 0 ? null : centroid, group.Sum(turn => turn.EndMs - turn.StartMs)));
        }

        return new SpeakerJoin.WindowResult(
            index, turns.Select(turn => new SpeakerJoin.WindowTurn(offsetMs + turn.StartMs, offsetMs + turn.EndMs, turn.Cluster)).ToList(), speakers);
    }
}
