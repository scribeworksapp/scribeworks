namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Journey.Engine;

// A 16 kHz mono 16-bit PCM WAV made from float samples, which is what the enrolment routes take as audio/wav.
public static class WavFile
{
    private const int SAMPLE_RATE = 16000;

    public static byte[] From(float[] samples)
    {
        var data = samples.Length * 2;
        using var stream = new MemoryStream(44 + data);
        using var writer = new BinaryWriter(stream);
        writer.Write("RIFF"u8);
        writer.Write(36 + data);
        writer.Write("WAVEfmt "u8);
        writer.Write(16);
        writer.Write((short)1);
        writer.Write((short)1);
        writer.Write(SAMPLE_RATE);
        writer.Write(SAMPLE_RATE * 2);
        writer.Write((short)2);
        writer.Write((short)16);
        writer.Write("data"u8);
        writer.Write(data);
        foreach (var sample in samples)
        {
            writer.Write((short)Math.Round(Math.Clamp(sample, -1f, 1f) * short.MaxValue));
        }

        writer.Flush();
        return stream.ToArray();
    }
}
