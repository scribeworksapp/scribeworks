using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;

/// <summary>
/// The pure part of checking one passage part: the measurements over its samples and the order the rules are applied in. Every number
/// here is a start value, to be calibrated later (D18).
/// </summary>
public static class EnrolmentRules
{
    // Start value: a part with less speech than this is turned down. Set so three parts can reach the 20 s minimum (D22).
    public const int MIN_PART_SPEECH_MS = 6000;

    // Start value: more than this share of a part's clipped samples (in percent) is distortion.
    public const double MAX_CLIPPED_PCT = 0.1;

    // Start value: a sample at or above this absolute value counts as clipped.
    public const double CLIP_LEVEL = 0.999;

    // Start value: speech louder than this (dBFS) is too loud.
    public const double MAX_LEVEL_DBFS = -6;

    // Start value: speech quieter than this (dBFS) is too quiet.
    public const double MIN_LEVEL_DBFS = -40;

    // Start value: less speech-over-background than this (dB) is too noisy.
    public const double MIN_SNR_DB = 10;

    // Start value: another voice with this share of the speech or less is ignored.
    public const double SECOND_VOICE_MAX_SHARE = 0.02;

    // Never report a level lower than this, so digital silence is not minus infinity.
    public const double LEVEL_FLOOR_DBFS = -120;

    // The SNR reported when there are no pauses to measure the background in.
    public const double SNR_CEILING_DB = 60;

    // The SNR is measured above this frequency (Hz), the bottom of the speech band, so mains hum and room rumble under a voice are not
    // counted as background noise. The LibriVox test clips carry hum at about -37 dBFS that made clean speech read as 4 dB.
    public const double SNR_HIGH_PASS_HZ = 120;

    /// <summary>The verdict for one part, null when it is fine. The first rule that hits wins, in the order the rules are written.</summary>
    public static string? Reason(int speechMs, double levelDbfs, double clippedPct, double snrDb, bool anotherVoice)
    {
        if (clippedPct > MAX_CLIPPED_PCT)
        {
            return ChunkReasons.CLIPPED;
        }

        if (levelDbfs > MAX_LEVEL_DBFS)
        {
            return ChunkReasons.TOO_LOUD;
        }

        if (levelDbfs < MIN_LEVEL_DBFS)
        {
            return ChunkReasons.TOO_QUIET;
        }

        if (snrDb < MIN_SNR_DB)
        {
            return ChunkReasons.TOO_NOISY;
        }

        if (anotherVoice)
        {
            return ChunkReasons.ANOTHER_VOICE;
        }

        return speechMs < MIN_PART_SPEECH_MS ? ChunkReasons.TOO_SHORT : null;
    }

    /// <summary>The share of samples at or above the clip level, in percent.</summary>
    public static double ClippedPct(float[] samples)
    {
        if (samples.Length == 0)
        {
            return 0;
        }

        var clipped = samples.Count(x => Math.Abs(x) >= CLIP_LEVEL);
        return 100.0 * clipped / samples.Length;
    }

    /// <summary>RMS level in dBFS of the speech, or of the whole part when there is no speech. Never lower than the floor.</summary>
    public static double Level(float[] samples, IReadOnlyList<(int StartMs, int EndMs)> speech)
    {
        var (speechEnergy, speechCount, _, _) = Energies(samples, speech);
        if (speechCount == 0)
        {
            return Db(samples.Length == 0 ? 0 : samples.Sum(x => (double)x * x) / samples.Length);
        }

        return Db(speechEnergy / speechCount);
    }

    /// <summary>
    /// Speech energy over the energy of the pauses, in dB, both measured in the speech band (above SNR_HIGH_PASS_HZ). With no pauses
    /// (or no speech) it is the ceiling.
    /// </summary>
    public static double Snr(float[] samples, IReadOnlyList<(int StartMs, int EndMs)> speech)
    {
        var (speechEnergy, speechCount, otherEnergy, otherCount) = Energies(HighPass(samples, SNR_HIGH_PASS_HZ), speech);
        if (speechCount == 0 || otherCount == 0)
        {
            return SNR_CEILING_DB;
        }

        var other = otherEnergy / otherCount;
        if (other <= 0)
        {
            return SNR_CEILING_DB;
        }

        var snr = 10 * Math.Log10(speechEnergy / speechCount / other);
        return Math.Min(snr, SNR_CEILING_DB);
    }

    /// <summary>Sorts the stretches and joins the ones that touch or overlap.</summary>
    public static IReadOnlyList<(int StartMs, int EndMs)> Merge(IEnumerable<(int StartMs, int EndMs)> stretches)
    {
        var merged = new List<(int StartMs, int EndMs)>();
        foreach (var stretch in stretches.Where(s => s.EndMs > s.StartMs).OrderBy(s => s.StartMs))
        {
            if (merged.Count > 0 && stretch.StartMs <= merged[^1].EndMs)
            {
                merged[^1] = (merged[^1].StartMs, Math.Max(merged[^1].EndMs, stretch.EndMs));
            }
            else
            {
                merged.Add(stretch);
            }
        }

        return merged;
    }

    /// <summary>Total length of already merged stretches.</summary>
    public static int Milliseconds(IReadOnlyList<(int StartMs, int EndMs)> merged) => merged.Sum(s => s.EndMs - s.StartMs);

    // The sum of squares and the count of the samples inside the merged stretches, and of those outside them.
    private static (double SpeechEnergy, long SpeechCount, double OtherEnergy, long OtherCount) Energies(
        float[] samples, IReadOnlyList<(int StartMs, int EndMs)> speech)
    {
        var merged = Merge(speech);
        double speechEnergy = 0;
        long speechCount = 0;
        var at = 0;
        double total = 0;
        foreach (var stretch in merged)
        {
            var from = Math.Clamp(ToSample(stretch.StartMs), at, samples.Length);
            var to = Math.Clamp(ToSample(stretch.EndMs), from, samples.Length);
            total += Sum(samples, at, from);
            speechEnergy += Sum(samples, from, to);
            speechCount += to - from;
            at = to;
        }

        total += Sum(samples, at, samples.Length);
        var otherCount = samples.Length - speechCount;
        return (speechEnergy, speechCount, total, otherCount);
    }

    // A second-order Butterworth high-pass (the RBJ cookbook biquad) at the given cut-off, over 16 kHz samples.
    private static float[] HighPass(float[] samples, double cutoffHz)
    {
        var w0 = 2 * Math.PI * cutoffHz / FfmpegPcmReader.SAMPLE_RATE;
        var alpha = Math.Sin(w0) / (2 * Math.Sqrt(0.5));
        var cos = Math.Cos(w0);
        var a0 = 1 + alpha;
        var b0 = (1 + cos) / 2 / a0;
        var b1 = -(1 + cos) / a0;
        var b2 = b0;
        var a1 = -2 * cos / a0;
        var a2 = (1 - alpha) / a0;

        var filtered = new float[samples.Length];
        double x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (var i = 0; i < samples.Length; i++)
        {
            double x0 = samples[i];
            var y0 = (b0 * x0) + (b1 * x1) + (b2 * x2) - (a1 * y1) - (a2 * y2);
            filtered[i] = (float)y0;
            x2 = x1;
            x1 = x0;
            y2 = y1;
            y1 = y0;
        }

        return filtered;
    }

    private static int ToSample(int ms) => (int)((long)ms * FfmpegPcmReader.SAMPLE_RATE / 1000);

    private static double Sum(float[] samples, int from, int to)
    {
        double sum = 0;
        for (var i = from; i < to; i++)
        {
            sum += (double)samples[i] * samples[i];
        }

        return sum;
    }

    private static double Db(double meanSquare) => meanSquare <= 0 ? LEVEL_FLOOR_DBFS : Math.Max(LEVEL_FLOOR_DBFS, 10 * Math.Log10(meanSquare));
}
