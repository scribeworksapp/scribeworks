using ScribeWorks.WebApi.Tests.VoiceProfiles.Journey.Engine;

namespace ScribeWorks.WebApi.Tests.Corrections.Export;

// A real 16 kHz mono WAV ffmpeg decodes: a rising sweep, so no two stretches of it are the same and a clip cut from the wrong place differs.
public static class TestWav
{
    public const int SAMPLE_RATE = 16000;
    private const double START_HZ = 200;
    private const double SWEEP_HZ_PER_SECOND = 150;
    private const double AMPLITUDE = 0.5;

    private static float[] Samples(double seconds)
    {
        var samples = new float[(int)(seconds * SAMPLE_RATE)];
        for (var i = 0; i < samples.Length; i++)
        {
            var t = (double)i / SAMPLE_RATE;
            samples[i] = (float)(AMPLITUDE * Math.Sin(2 * Math.PI * (START_HZ * t + SWEEP_HZ_PER_SECOND * t * t / 2)));
        }

        return samples;
    }

    public static byte[] Tone(double seconds) => WavFile.From(Samples(seconds));
}
