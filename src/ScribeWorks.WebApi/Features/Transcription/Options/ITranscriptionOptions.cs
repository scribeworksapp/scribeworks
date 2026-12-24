using ScribeWorks.WebApi.Features.Transcription.Contracts;

namespace ScribeWorks.WebApi.Features.Transcription.Options;

// What the phone may offer the person (K6).
public interface ITranscriptionOptions
{
    Task<TranscriptionOptionsView> ViewAsync();

    // The person agrees to send audio to this provider. Answers the view again.
    Task<TranscriptionOptionsView> ConsentAsync(Guid providerId);
}
