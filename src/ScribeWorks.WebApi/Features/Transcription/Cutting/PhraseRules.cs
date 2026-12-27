using System.Text;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Transcription.Engine;

namespace ScribeWorks.WebApi.Features.Transcription.Cutting;

// The per-phrase rules of the phone's cutter, ported: phraseGain.ts, phraseLevel.ts and thinRetry.ts (the second-decode rule the retry
// trial picked, "whisper-thirds@2", and Parakeet's retry of an empty one). Constants keep the phone's names and values.
[RegisterSingleton(For = typeof(IPhraseRules))]
public sealed class PhraseRules : IPhraseRules
{
    private const int FRAME = EnergyPhraseSegmenter.FRAME_SAMPLES; // 20 ms at 16 kHz
    private const double PERCENTILE = 0.95;
    private const double PHRASE_LEVEL = 0.06; // raise each piece until the 95th percentile of its own frame RMS reaches this level
    private const double FLOOR_DB = -120;

    private const double VOICE_MARGIN = 3.1622776601683795; // 10 ** (10 / 20): voice is 10 dB over the piece's own 10th percentile frame
    private const double FLOOR_PERCENTILE = 0.1; // nearest rank
    private const double MIN_VOICE_S = 2;
    private const double MAX_WORDS_PER_VOICE_S = 1;
    private const int FRAMES_PER_SECOND = 50;
    private const int SMOOTH_FRAMES = 5; // cut points come from a 5-frame mean of the frame levels
    private const int TWELFTHS = 12;
    private const int RATE = 16000;
    private const double EMPTY_MIN_VOICE_S = 1;
    private const int MIN_LETTERS = 2; // fewer is empty
    private const int SIDE_SILENCE = 2 * RATE; // samples of silence on each side
    private const int MIN_PADDED = 8 * RATE; // and more on both sides until the whole is this long

    // A cut falls in twelfths 3 to 5 and 7 to 9 of the piece.
    private static readonly (int From, int To)[] _cutWindows = [(3, 5), (7, 9)];

    // The factor to raise a phrase by: its 95th percentile frame RMS is lifted to PHRASE_LEVEL, never lowered and never past +-1.
    // 1 when the phrase is left as it is.
    public float Gain(float[] samples)
    {
        if (samples.Length < FRAME)
        {
            return 1f;
        }
        var loud = Percentile(FrameLevels(samples), PERCENTILE);
        if (!(loud > 0))
        {
            return 1f;
        }
        double peak = 0;
        foreach (var sample in samples)
        {
            peak = Math.Max(peak, Math.Abs((double)sample));
        }
        var wanted = Math.Floor(PHRASE_LEVEL / loud * 10000 + 0.5) / 10000; // Math.round: halves go up
        var gain = Math.Min(wanted, 1 / peak);
        return gain > 1 ? (float)gain : 1f;
    }

    // How loud a phrase is: the 95th percentile (nearest rank) of the RMS of its 20 ms frames, in dBFS, never under -120. Null when
    // there is less than one frame.
    public double? LevelDb(float[] samples)
    {
        var frames = samples.Length / FRAME;
        if (frames == 0)
        {
            return null;
        }
        var levels = FrameLevels(samples);
        levels.Sort();
        var rms = levels[(int)Math.Ceiling(PERCENTILE * frames) - 1];
        return rms > 0 ? Math.Max(FLOOR_DB, 20 * Math.Log10(rms)) : FLOOR_DB;
    }

    // Decodes one phrase. raw is the phrase as cut (the retry tests read only this), gain is what Gain made of it and the engine decodes
    // the raised samples. A thin Whisper phrase is cut in thirds at its quietest points and decoded again; the second result is kept
    // only when it has more words and isn't a label or silence phrase. An empty Parakeet phrase has its own rule, RetryEmptyAsync.
    public async Task<PhraseText> DecodeWithRetryAsync(Func<float[], Task<PhraseText>> decode, float[] raw, float gain, string modelId)
    {
        var gained = Raise(raw, gain);
        var first = await decode(gained);
        if (modelId.StartsWith("parakeet-", StringComparison.Ordinal))
        {
            return await RetryEmptyAsync(decode, first, raw, gained);
        }
        if (!modelId.StartsWith("whisper-", StringComparison.Ordinal))
        {
            return first;
        }

        var levels = FrameLevels(raw);
        var voice = VoiceSeconds(levels);
        if (voice < MIN_VOICE_S || CountWords(first.Text) >= MAX_WORDS_PER_VOICE_S * voice)
        {
            return first;
        }

        var edges = new List<int> { 0 };
        edges.AddRange(QuietCuts(levels));
        edges.Add(gained.Length);
        var texts = new List<string>();
        for (var i = 0; i + 1 < edges.Count; i++)
        {
            var part = await decode(gained[edges[i]..edges[i + 1]]);
            if (!string.IsNullOrEmpty(part.Text))
            {
                texts.Add(part.Text);
            }
        }
        var text = string.Join(' ', texts);
        // The trial rejects a label or a silence phrase at any level, so the level is passed as the quietest there is.
        var fuller = CountWords(text) > CountWords(first.Text) && !NoiseLines.IsNoise(text, double.NegativeInfinity);
        return fuller ? new PhraseText(text, first.Language) : first;
    }

    // A Parakeet phrase with at least 1 s of voice that comes back with fewer than 2 letters is decoded once more with silence around
    // it. The second result is kept only when it has letters and isn't noise at the raw phrase's own level.
    private async Task<PhraseText> RetryEmptyAsync(Func<float[], Task<PhraseText>> decode, PhraseText first, float[] raw, float[] gained)
    {
        if (HasLetters(first.Text) || VoiceSeconds(FrameLevels(raw)) < EMPTY_MIN_VOICE_S)
        {
            return first;
        }
        var second = await decode(WithSilence(gained));
        return HasLetters(second.Text) && !NoiseLines.IsNoise(second.Text, LevelDb(raw)) ? second : first;
    }

    // Runes, not chars, so a letter outside the basic plane counts once, as \p{L} does on the phone.
    private static bool HasLetters(string text) => text.EnumerateRunes().Count(Rune.IsLetter) >= MIN_LETTERS;

    // The samples with silence on both sides. An odd sample of the fill goes behind.
    private static float[] WithSilence(float[] samples)
    {
        var fill = Math.Max(0, MIN_PADDED - samples.Length - 2 * SIDE_SILENCE);
        var front = SIDE_SILENCE + fill / 2;
        var padded = new float[samples.Length + 2 * SIDE_SILENCE + fill];
        samples.CopyTo(padded, front);
        return padded;
    }

    private static float[] Raise(float[] raw, float gain)
    {
        if (!(gain > 1f))
        {
            return raw;
        }
        var raised = new float[raw.Length];
        for (var i = 0; i < raw.Length; i++)
        {
            raised[i] = (float)((double)raw[i] * gain);
        }
        return raised;
    }

    private static List<double> FrameLevels(float[] samples)
    {
        var levels = new List<double>(samples.Length / FRAME);
        for (var start = 0; start + FRAME <= samples.Length; start += FRAME)
        {
            var total = 0.0;
            for (var i = start; i < start + FRAME; i++)
            {
                total += (double)samples[i] * samples[i];
            }
            levels.Add(Math.Sqrt(total / FRAME));
        }
        return levels;
    }

    // Linear interpolation between the two nearest ranks, the same as numpy's default percentile.
    private static double Percentile(List<double> values, double fraction)
    {
        var sorted = values.Order().ToList();
        var position = fraction * (sorted.Count - 1);
        var low = (int)Math.Floor(position);
        var high = (int)Math.Ceiling(position);
        return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
    }

    private static double VoiceSeconds(List<double> levels)
    {
        if (levels.Count == 0)
        {
            return 0;
        }
        var sorted = levels.Order().ToList();
        var floor = sorted[Math.Max(0, (int)Math.Ceiling(FLOOR_PERCENTILE * sorted.Count) - 1)];
        var least = floor * VOICE_MARGIN;
        return levels.Count(level => level > 0 && level >= least) / (double)FRAMES_PER_SECOND;
    }

    // Words the way every language counts them, so text without spaces (Thai, Japanese) isn't one long word.
    private static double CountWords(string text) => SpeechLength.Exact([text]);

    // The cut points as sample offsets into the piece: the quietest smoothed frame in each window.
    private static List<int> QuietCuts(List<double> levels)
    {
        var n = levels.Count;
        var half = SMOOTH_FRAMES / 2;
        var smooth = new double[n];
        for (var i = 0; i < n; i++)
        {
            var sum = 0.0;
            for (var j = i - half; j <= i + half; j++)
            {
                if (j >= 0 && j < n)
                {
                    sum += levels[j];
                }
            }
            smooth[i] = sum / SMOOTH_FRAMES;
        }
        var cuts = new List<int>();
        foreach (var (from, to) in _cutWindows)
        {
            var first = from * n / TWELFTHS;
            var last = to * n / TWELFTHS;
            var best = first;
            for (var i = first + 1; i < last; i++)
            {
                if (smooth[i] < smooth[best])
                {
                    best = i;
                }
            }
            cuts.Add(best * FRAME);
        }
        return cuts;
    }
}
