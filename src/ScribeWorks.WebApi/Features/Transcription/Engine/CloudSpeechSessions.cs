using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Engine;

// Stand-in: no cloud model can be opened yet.
// TODO: the sessions that call the providers in Settings › AI replace this.
[RegisterSingleton(For = typeof(ICloudSpeechSessions))]
public sealed class CloudSpeechSessions : ICloudSpeechSessions
{
    public Task<ISpeechSession> OpenAsync(SpeechModelRef model, CancellationToken cancellationToken)
        => throw new SpeechModelUnavailableException($"The cloud speech model {model} can't be opened on this server yet.");
}
