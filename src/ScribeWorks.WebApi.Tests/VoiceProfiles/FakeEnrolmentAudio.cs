using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles;

// Enrolment audio with no ffmpeg: the body is little-endian float32 samples. An empty body, or one that isn't a whole number of
// floats, is 400 bad_audio, as the real decoder answers for audio it can't read.
public sealed class FakeEnrolmentAudio : IEnrolmentAudio
{
    public static byte[] BytesOf(params float[] samples)
    {
        var bytes = new byte[samples.Length * sizeof(float)];
        for (var i = 0; i < samples.Length; i++)
        {
            BitConverter.TryWriteBytes(bytes.AsSpan(i * sizeof(float)), samples[i]);
        }

        return bytes;
    }

    public async Task<float[]> ReadAsync(Stream body, string contentType, CancellationToken ct)
    {
        using var memory = new MemoryStream();
        await body.CopyToAsync(memory, ct);
        var bytes = memory.ToArray();
        if (bytes.Length == 0 || bytes.Length % sizeof(float) != 0)
        {
            throw new BadRequestException(VoiceErrors.BAD_AUDIO);
        }

        var samples = new float[bytes.Length / sizeof(float)];
        for (var i = 0; i < samples.Length; i++)
        {
            samples[i] = BitConverter.ToSingle(bytes, i * sizeof(float));
        }

        return samples;
    }
}
