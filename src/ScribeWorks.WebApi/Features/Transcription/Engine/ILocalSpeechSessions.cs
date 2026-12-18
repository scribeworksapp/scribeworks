using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Engine;

// The local half: models run in process with sherpa-onnx.
public interface ILocalSpeechSessions
{
    Task<ISpeechSession> OpenAsync(SpeechModelRef model, CancellationToken cancellationToken);
}
