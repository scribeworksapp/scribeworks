using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Transcription.Engine.Local;
using ScribeWorks.WebApi.Features.Transcription.Files;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Engine;

// Stays in the Engine namespace, where the stand-in was, so its callers don't change. Opens the K1 models that the server runs itself. The job holds HeavyJobGate while a session is open, so this adds no gate.
[RegisterSingleton(For = typeof(ILocalSpeechSessions))]
public sealed class LocalSpeechSessions(IModelCache cache) : ILocalSpeechSessions
{
    public async Task<ISpeechSession> OpenAsync(SpeechModelRef model, CancellationToken cancellationToken)
    {
        var entry = (model.IsCloud ? null : SpeechModelCatalog.Find(model.ModelId))
            ?? throw new SpeechModelUnavailableException($"The local speech model {model} is not one this server knows.");
        var folder = await cache.EnsureLocalAsync(entry, null, cancellationToken);
        // Loading reads gigabytes for a large model, so it runs off the request thread.
        return await Task.Run(() => LocalSpeechSession.Open(entry, folder), cancellationToken);
    }
}
