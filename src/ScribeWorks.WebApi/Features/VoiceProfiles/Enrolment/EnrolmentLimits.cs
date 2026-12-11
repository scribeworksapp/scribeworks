using System.Net.Http.Headers;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;

// The numbers and the cheap checks behind enrolment: how big a part may be, which audio types are accepted, how long a part
// stays useful, and how much speech a profile needs (D22). NOT_ALIKE_BELOW is a start value, calibrated later (D18).
public static class EnrolmentLimits
{
    public const int MAX_PART_BYTES = 5 * 1024 * 1024;

    public const int MAX_SAMPLES = 60 * 16_000;

    public const int FIRST_STEP = 1;

    public const int LAST_STEP = 3;

    public const int NEEDED_MS = 30_000;

    public const int MINIMUM_MS = 20_000;

    public const double NOT_ALIKE_BELOW = 0.55;

    public static readonly TimeSpan PartLifetime = TimeSpan.FromMinutes(30);

    private static readonly HashSet<string> AudioTypes = new(["audio/webm", "audio/ogg", "audio/mp4", "audio/m4a", "audio/wav"], StringComparer.Ordinal);

    // The media type, lower-cased and without parameters (audio/webm;codecs=opus is audio/webm), parsed as RecordingService does.
    // 400 bad_audio when it isn't one of the accepted audio types.
    public static string RequireAudioType(string? contentType)
    {
        var mediaType = MediaTypeHeaderValue.TryParse(contentType, out var parsed) ? parsed.MediaType?.ToLowerInvariant() : null;
        return mediaType is not null && AudioTypes.Contains(mediaType) ? mediaType : throw new BadRequestException(VoiceErrors.BAD_AUDIO);
    }

    // Reads at most MAX_PART_BYTES from the body and stops one byte past it, which is 400 bad_audio. The controller's size
    // attribute may not run under TestServer, so the service checks too.
    public static async Task<MemoryStream> ReadBoundedAsync(Stream body, CancellationToken ct)
    {
        var memory = new MemoryStream();
        var buffer = new byte[81_920];
        while (memory.Length <= MAX_PART_BYTES)
        {
            var wanted = (int)Math.Min(buffer.Length, MAX_PART_BYTES + 1L - memory.Length);
            var read = await body.ReadAsync(buffer.AsMemory(0, wanted), ct);
            if (read == 0)
            {
                break;
            }

            await memory.WriteAsync(buffer.AsMemory(0, read), ct);
        }

        if (memory.Length > MAX_PART_BYTES)
        {
            await memory.DisposeAsync();
            throw new BadRequestException(VoiceErrors.BAD_AUDIO);
        }

        memory.Position = 0;
        return memory;
    }
}
