namespace ScribeWorks.WebApi.Tests.Transcription.Cutting;

// One part of a recipe: seeded hiss or digital silence.
public sealed record PartGolden(string Kind, int Ms, double Amp, long Seed);

// Rebuilds the synthetic audio of a golden. Hiss is the phone's test-support hiss(): a 32-bit linear congruential generator scaled in
// double, so the samples are bit-identical to the TypeScript's (only Math.sin is not, which is why one scenario stores its samples).
internal static class GoldenAudio
{
    public static IReadOnlyList<float> Build(IReadOnlyList<PartGolden> parts) => [.. parts.SelectMany(Part)];

    public static IReadOnlyList<float> FromBase64(string samples)
    {
        var bytes = Convert.FromBase64String(samples);
        var floats = new float[bytes.Length / sizeof(float)];
        Buffer.BlockCopy(bytes, 0, floats, 0, bytes.Length);
        return floats;
    }

    public static double Sum(IReadOnlyCollection<float> samples)
    {
        var total = 0.0;
        foreach (var sample in samples)
        {
            total += sample;
        }
        return total;
    }

    private static float[] Part(PartGolden part) => part.Kind == "hiss" ? Hiss(part.Ms, part.Amp, part.Seed) : new float[part.Ms * 16000 / 1000];

    private static float[] Hiss(int ms, double amplitude, long seed)
    {
        var output = new float[ms * 16000 / 1000];
        var state = (ulong)seed;
        for (var i = 0; i < output.Length; i++)
        {
            state = (state * 1664525 + 1013904223) & 0xFFFFFFFF;
            output[i] = (float)(amplitude * ((state / 4294967295.0) * 2 - 1));
        }
        return output;
    }
}
