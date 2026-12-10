using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;

// Checks one decoded passage part: speech length, level, clipping, noise and another voice.
public interface IEnrolmentAnalyser
{
    Task<ChunkAnalysis> AnalyseAsync(float[] samples16k, CancellationToken ct);
}

// Finds the speech and any other voice from the shared segmenter's raw segments, measures the part, applies EnrolmentRules and, when
// the part is fine, makes its print from the main voice's speech. Each native call (a segment, an embed) takes the engine's gate on
// its own, so this never holds it across two of them. Nothing is kept: samples and prints live for this one call.
[RegisterSingleton(For = typeof(IEnrolmentAnalyser))]
public sealed class EnrolmentAnalyser(ISpeakerSegmenter segmenter, IVoiceEmbedder embedder) : IEnrolmentAnalyser
{
    public async Task<ChunkAnalysis> AnalyseAsync(float[] samples16k, CancellationToken ct)
    {
        var turns = await segmenter.SegmentAsync(samples16k, ct);
        var voices = turns
            .GroupBy(turn => turn.Cluster)
            .Select(group => EnrolmentRules.Merge(group.Select(turn => (turn.StartMs, turn.EndMs))))
            .OrderByDescending(EnrolmentRules.Milliseconds)
            .ToList();
        var allSpeech = EnrolmentRules.Merge(turns.Select(turn => (turn.StartMs, turn.EndMs)));
        var main = voices.Count > 0 ? voices[0] : [];
        var speechMs = EnrolmentRules.Milliseconds(main);
        var level = EnrolmentRules.Level(samples16k, allSpeech);
        var clippedPct = EnrolmentRules.ClippedPct(samples16k);
        var snr = EnrolmentRules.Snr(samples16k, allSpeech);

        // The rules that need no voice print come first; only a part that gets past them is embedded.
        var early = EnrolmentRules.Reason(speechMs, level, clippedPct, snr, anotherVoice: false);
        if (early != null && early != ChunkReasons.TOO_SHORT)
        {
            return new ChunkAnalysis(speechMs, level, clippedPct, snr, false, early, null);
        }

        float[]? print = null;
        var anotherVoice = false;
        var others = voices.Skip(1)
            .Where(voice => EnrolmentRules.Milliseconds(voice) > EnrolmentRules.SECOND_VOICE_MAX_SHARE * EnrolmentRules.Milliseconds(allSpeech))
            .ToList();
        if (main.Count > 0 && others.Count > 0)
        {
            print = await embedder.EmbedAsync(Join(samples16k, main), ct);
            foreach (var other in others)
            {
                var otherPrint = await embedder.EmbedAsync(Join(samples16k, other), ct);
                if (Cosine(print, otherPrint) < SpeakerTuning.JOIN_THRESHOLD)
                {
                    anotherVoice = true;
                    break;
                }
            }
        }

        var reason = EnrolmentRules.Reason(speechMs, level, clippedPct, snr, anotherVoice);
        if (reason != null)
        {
            return new ChunkAnalysis(speechMs, level, clippedPct, snr, anotherVoice, reason, null);
        }

        print ??= await embedder.EmbedAsync(Join(samples16k, main), ct);
        return new ChunkAnalysis(speechMs, level, clippedPct, snr, false, null, print);
    }

    // The samples of the stretches laid end to end.
    private static float[] Join(float[] samples, IReadOnlyList<(int StartMs, int EndMs)> stretches)
    {
        var pieces = new List<float>();
        foreach (var (startMs, endMs) in stretches)
        {
            var from = Math.Clamp((int)((long)startMs * FfmpegPcmReader.SAMPLE_RATE / 1000), 0, samples.Length);
            var to = Math.Clamp((int)((long)endMs * FfmpegPcmReader.SAMPLE_RATE / 1000), from, samples.Length);
            pieces.AddRange(samples.AsSpan(from, to - from).ToArray());
        }

        return pieces.ToArray();
    }

    // Both prints are L2-normalised, so the dot product is the cosine; the division keeps it right for a vector that isn't.
    private static double Cosine(float[] a, float[] b)
    {
        double dot = 0;
        double na = 0;
        double nb = 0;
        for (var i = 0; i < Math.Min(a.Length, b.Length); i++)
        {
            dot += (double)a[i] * b[i];
            na += (double)a[i] * a[i];
            nb += (double)b[i] * b[i];
        }

        return na == 0 || nb == 0 ? 0 : dot / Math.Sqrt(na * nb);
    }
}
