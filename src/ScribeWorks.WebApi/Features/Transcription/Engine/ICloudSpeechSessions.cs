using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Engine;

// The cloud half: models reached through the providers in Settings › AI.
public interface ICloudSpeechSessions
{
    Task<ISpeechSession> OpenAsync(SpeechModelRef model, CancellationToken cancellationToken);
}
