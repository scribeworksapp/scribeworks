using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Ai.Transcription;

// OpenAI's POST /v1/audio/transcriptions, for phones: a multipart form with the WAV clip as `file` and an optional `language`.
// A phone's HTTP stack sends text more reliably than binary, so the same call also takes OpenRouter's JSON shape, the clip as
// base64 in `input_audio.data`. The model is the admin's choice (Settings › AI › Transcription), so a `model` field is ignored. Any signed-in person or phone
// may call it; what it costs shows under that person in Settings › Usage.
[Route("api/transcriptions")]
public partial class TranscriptionController(ITranscriptionService transcription) : ApiControllerBase
{
    // A phrase from a phone is at most 15 s, about half a megabyte of 16 kHz WAV. 4 MiB is about two minutes of it.
    private const int MAX_BYTES = 4 * 1024 * 1024;

    // Base64 is a third larger than the bytes it carries.
    private const int MAX_JSON_BYTES = MAX_BYTES / 3 * 4 + 4096;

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

        var bytes = new byte[file.Length];
        await using (var stream = file.OpenReadStream())
        {
            await stream.ReadExactlyAsync(bytes, cancellationToken);
        }

        return await ListenAsync(bytes, language, cancellationToken);
    }

    [HttpPost]
    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [RequestSizeLimit(MAX_JSON_BYTES)]
    [Consumes("application/json")]
    [ProducesResponseType<TranscriptionView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status502BadGateway)]
    public async Task<TranscriptionView> PostJson(TranscriptionJson request, CancellationToken cancellationToken)
    {
        var data = request.InputAudio?.Data;
        var bytes = new byte[(data?.Length ?? 0) / 4 * 3 + 3];
        if (string.IsNullOrEmpty(data) || !Convert.TryFromBase64String(data, bytes, out var written) || written == 0 || written > MAX_BYTES)
        {
            throw new BadRequestException("invalid_audio", "input_audio");
        }

        return await ListenAsync(bytes.AsMemory(0, written), request.Language, cancellationToken);
    }

    private async Task<TranscriptionView> ListenAsync(ReadOnlyMemory<byte> bytes, string? language, CancellationToken cancellationToken)
    {
        if (!string.IsNullOrEmpty(language) && !LanguageCode().IsMatch(language))
        {
            throw new BadRequestException("invalid_language", "language");
        }

        // A WAV file starts "RIFF", four size bytes, then "WAVE".
        var head = bytes.Span;
        if (head.Length < 12 || !head[..4].SequenceEqual("RIFF"u8) || !head.Slice(8, 4).SequenceEqual("WAVE"u8))
        {
            throw new BadRequestException("invalid_audio", "file");
        }

        return await transcription.TranscribeAsync(bytes, string.IsNullOrEmpty(language) ? null : language, cancellationToken);
    }

    [GeneratedRegex("^[a-z]{2,8}$")]
    private static partial Regex LanguageCode();
}

/// <summary>The JSON form of POST /api/transcriptions, shaped like OpenRouter's: the WAV clip as base64 in InputAudio.Data and an optional Whisper language code.</summary>
public record TranscriptionJson(
    [property: JsonPropertyName("input_audio")] TranscriptionAudio? InputAudio,
    string? Language);

public record TranscriptionAudio(string? Data, string? Format);
