using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Tests.Transcription.Journey;

// The native engine at the boundary, under the real dispatch: a local reference reaches the scripted fake and a cloud one never does,
// because SpeechTranscribers sends it to the real cloud half and its stubbed socket.
public sealed class LocalSessionsEdge(ISpeechTranscribers fake) : ILocalSpeechSessions
{
    public Task<ISpeechSession> OpenAsync(SpeechModelRef model, CancellationToken cancellationToken) => fake.OpenAsync(model, cancellationToken);
}
