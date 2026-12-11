using System.Net.Http.Headers;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// Decodes one uploaded enrolment part to 16 kHz mono samples. The audio is never kept: the body is copied to a temp file for
// ffmpeg, which is deleted in finally whether decoding worked or not. Anything that is not a short clip of a listed type is
// 400 bad_audio.
[RegisterSingleton(For = typeof(IEnrolmentAudio))]
public class EnrolmentAudio : IEnrolmentAudio
{
    public const int MAX_BYTES = 5 * 1024 * 1024;
    public const int MAX_SECONDS = 60;
    public const string BAD_AUDIO = "bad_audio";

    // The types the browser and the phone send, with the extension each gets so ffmpeg can tell the container.
    private static readonly Dictionary<string, string> extensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ["audio/webm"] = ".webm",
        ["audio/ogg"] = ".ogg",
        ["audio/mp4"] = ".mp4",
        ["audio/m4a"] = ".m4a",
        ["audio/wav"] = ".wav",
    };

    public async Task<float[]> ReadAsync(Stream body, string contentType, CancellationToken ct)
    {
        var extension = ExtensionOf(contentType);
        var path = Path.Combine(Path.GetTempPath(), $"scribeworks-enrol-{Guid.NewGuid():N}{extension}");
        try
        {
            await CopyAsync(body, path, ct);
            // Read one second past the limit: enough to tell the clip is too long without decoding more.
            var samples = await DecodeAsync(path, ct);
            if (samples.Length == 0 || samples.Length > (long)MAX_SECONDS * FfmpegPcmReader.SAMPLE_RATE)
            {
                throw new BadRequestException(BAD_AUDIO);
            }

            return samples;
        }
        finally
        {
            File.Delete(path);
        }
    }

    // The extension for a content type, matched on its media type with parameters ignored. Throws bad_audio for any other type.
    public static string ExtensionOf(string? contentType)
    {
        if (!MediaTypeHeaderValue.TryParse(contentType, out var parsed) || parsed.MediaType is not { } mediaType
            || !extensions.TryGetValue(mediaType, out var extension))
        {
            throw new BadRequestException(BAD_AUDIO);
        }

        return extension;
    }

    // Copies the body, counting as it goes, and stops at the first byte over the limit.
    private static async Task CopyAsync(Stream body, string path, CancellationToken ct)
    {
        await using var file = new FileStream(path, FileMode.Create, FileAccess.Write, FileShare.None);
        var buffer = new byte[64 * 1024];
        long total = 0;
        int read;
        while ((read = await body.ReadAsync(buffer, ct)) > 0)
        {
            total += read;
            if (total > MAX_BYTES)
            {
                throw new BadRequestException(BAD_AUDIO);
            }

            await file.WriteAsync(buffer.AsMemory(0, read), ct);
        }
    }

    private static async Task<float[]> DecodeAsync(string path, CancellationToken ct)
    {
        try
        {
            return await FfmpegPcmReader.ReadAsync(path, 0, (MAX_SECONDS + 1) * 1000, ct);
        }
        catch (DiarizationException)
        {
            throw new BadRequestException(BAD_AUDIO);
        }
    }
}
