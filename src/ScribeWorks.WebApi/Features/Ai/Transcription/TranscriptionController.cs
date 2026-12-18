using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Ai.Transcription;

// OpenAI's POST /v1/audio/transcriptions, for phones: a multipart form with the WAV clip as `file` and an optional `language`.
// The model is the admin's choice (Settings › AI › Transcription), so a `model` field is ignored. Any signed-in person or phone
// may call it; what it costs shows under that person in Settings › Usage.
[Route("api/transcriptions")]
public partial class TranscriptionController(ITranscriptionService transcription) : ApiControllerBase
{
    // A phrase from a phone is at most 15 s, about half a megabyte of 16 kHz WAV. 4 MiB is about two minutes of it.
    private const int MAX_BYTES = 4 * 1024 * 1024;

    [HttpPost]
    [RequestSizeLimit(MAX_BYTES + 4096)]
    [RequestFormLimits(MultipartBodyLengthLimit = MAX_BYTES + 4096)]
    [Consumes("multipart/form-data")]
    [ProducesResponseType<TranscriptionView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status502BadGateway)]
    public async Task<TranscriptionView> Post([FromForm] IFormFile? file, [FromForm] string? language, CancellationToken cancellationToken)
    {
        if (file == null || file.Length == 0 || file.Length > MAX_BYTES)
        {
            throw new BadRequestException("invalid_audio", "file");
        }

        if (!string.IsNullOrEmpty(language) && !LanguageCode().IsMatch(language))
        {
            throw new BadRequestException("invalid_language", "language");
        }

        var bytes = new byte[file.Length];
        await using (var stream = file.OpenReadStream())
        {
            await stream.ReadExactlyAsync(bytes, cancellationToken);
        }

        // A WAV file starts "RIFF", four size bytes, then "WAVE".
        if (bytes.Length < 12 || Encoding.ASCII.GetString(bytes, 0, 4) != "RIFF" || Encoding.ASCII.GetString(bytes, 8, 4) != "WAVE")
        {
            throw new BadRequestException("invalid_audio", "file");
        }

        return await transcription.TranscribeAsync(bytes, string.IsNullOrEmpty(language) ? null : language, cancellationToken);
    }

    [GeneratedRegex("^[a-z]{2,8}$")]
    private static partial Regex LanguageCode();
}
