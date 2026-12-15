using ScribeWorks.WebApi.Tests.VoiceProfiles.Journey.Engine;

namespace ScribeWorks.WebApi.Tests.Corrections.Export;

// A real 16 kHz mono WAV of a steady tone, which ffmpeg decodes.
public static class TestWav
{
    private const int SAMPLE_RATE = 16000;
    private const double FREQUENCY = 440;
    private const double AMPLITUDE = 0.5;

    public static byte[] Tone(double seconds)
    {
        var samples = new float[(int)(seconds * SAMPLE_RATE)];
        for (var i = 0; i < samples.Length; i++)
        {
            samples[i] = (float)(AMPLITUDE * Math.Sin(2 * Math.PI * FREQUENCY * i / SAMPLE_RATE));
        }

        return WavFile.From(samples);
    }
}
