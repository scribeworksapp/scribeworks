namespace ScribeWorks.WebApi.Features.Ai.Transcription;

public interface ITranscriptionService
{
    // Sends one WAV clip to the model an admin set for Transcription. 409 transcription_not_set_up when none is set; 502 with
    // provider_unreachable, provider_key, provider_credit, provider_error or provider_refused when the provider fails; 429
    // provider_busy when it is rate limiting.
    Task<TranscriptionView> TranscribeAsync(ReadOnlyMemory<byte> wav, string? language, CancellationToken cancellationToken);
}
