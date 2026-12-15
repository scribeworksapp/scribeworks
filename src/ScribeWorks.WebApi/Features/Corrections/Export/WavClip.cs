using System.Buffers.Binary;

namespace ScribeWorks.WebApi.Features.Corrections.Export;

// 16 kHz mono samples as a 16-bit PCM WAV file (C5): a 44-byte header, then each sample times 32768, rounded and clamped. The reader
// divides by 32768, so a sample it read comes back as the same 16-bit value.
public static class WavClip
{
    public const int SAMPLE_RATE = 16000;
    public const int HEADER_BYTES = 44;

    private const int BYTES_PER_SAMPLE = 2;
    private const float SCALE = 32768f;

    public static byte[] From(float[] samples)
    {
        var data = samples.Length * BYTES_PER_SAMPLE;
        var bytes = new byte[HEADER_BYTES + data];
        var span = bytes.AsSpan();
        "RIFF"u8.CopyTo(span);
        BinaryPrimitives.WriteInt32LittleEndian(span[4..], 36 + data);
        "WAVEfmt "u8.CopyTo(span[8..]);
        BinaryPrimitives.WriteInt32LittleEndian(span[16..], 16);
        BinaryPrimitives.WriteInt16LittleEndian(span[20..], 1);
        BinaryPrimitives.WriteInt16LittleEndian(span[22..], 1);
        BinaryPrimitives.WriteInt32LittleEndian(span[24..], SAMPLE_RATE);
        BinaryPrimitives.WriteInt32LittleEndian(span[28..], SAMPLE_RATE * BYTES_PER_SAMPLE);
        BinaryPrimitives.WriteInt16LittleEndian(span[32..], BYTES_PER_SAMPLE);
        BinaryPrimitives.WriteInt16LittleEndian(span[34..], 16);
        "data"u8.CopyTo(span[36..]);
        BinaryPrimitives.WriteInt32LittleEndian(span[40..], data);
        for (var i = 0; i < samples.Length; i++)
        {
            var value = Math.Clamp(MathF.Round(samples[i] * SCALE, MidpointRounding.AwayFromZero), short.MinValue, short.MaxValue);
            BinaryPrimitives.WriteInt16LittleEndian(span[(HEADER_BYTES + i * BYTES_PER_SAMPLE)..], (short)value);
        }

        return bytes;
    }
}
