using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Engine;

// Sends a reference to the local or the cloud half. A local reference never falls back to cloud, and the other way round.
[RegisterSingleton(For = typeof(ISpeechTranscribers))]
public sealed class SpeechTranscribers(ILocalSpeechSessions local, ICloudSpeechSessions cloud) : ISpeechTranscribers
{
    public Task<ISpeechSession> OpenAsync(SpeechModelRef model, CancellationToken cancellationToken)
        => model.IsCloud ? cloud.OpenAsync(model, cancellationToken) : local.OpenAsync(model, cancellationToken);
}
