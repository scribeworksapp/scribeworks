using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Engine;

// Stand-in: no local model can be opened yet.
// TODO: the sherpa-onnx sessions for Whisper, Cohere Transcribe and the transducer replace this.
[RegisterSingleton(For = typeof(ILocalSpeechSessions))]
public sealed class LocalSpeechSessions : ILocalSpeechSessions
{
    public Task<ISpeechSession> OpenAsync(SpeechModelRef model, CancellationToken cancellationToken)
        => throw new SpeechModelUnavailableException($"The local speech model {model} can't be opened on this server yet.");
}
