using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Engine;

// Opens a speech model, local or cloud, by its reference. Throws SpeechModelUnavailableException when it can't.
public interface ISpeechTranscribers
{
    Task<ISpeechSession> OpenAsync(SpeechModelRef model, CancellationToken cancellationToken);
}
