using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Engine;

// Opens a speech model, local or cloud, by its reference. Throws SpeechModelUnavailableException when it can't.
public interface ISpeechTranscribers
{
    Task<ISpeechSession> OpenAsync(SpeechModelRef model, CancellationToken cancellationToken);
}

// The local half: models run in process with sherpa-onnx.
public interface ILocalSpeechSessions
{
    Task<ISpeechSession> OpenAsync(SpeechModelRef model, CancellationToken cancellationToken);
}

// The cloud half: models reached through the providers in Settings › AI.
public interface ICloudSpeechSessions
{
    Task<ISpeechSession> OpenAsync(SpeechModelRef model, CancellationToken cancellationToken);
}
