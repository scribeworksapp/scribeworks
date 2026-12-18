using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Transcription.Engine.Local;
using ScribeWorks.WebApi.Features.Transcription.Files;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Engine;

// Opens the catalog's models that the server runs itself. The job holds HeavyJobGate while a session is open, so this adds no gate.
[RegisterSingleton(For = typeof(ILocalSpeechSessions))]
public sealed class LocalSpeechSessions(IModelCache cache) : ILocalSpeechSessions
{
    public async Task<ISpeechSession> OpenAsync(SpeechModelRef model, CancellationToken cancellationToken)
    {
        var entry = (model.IsCloud ? null : SpeechModelCatalog.Find(model.ModelId))
            ?? throw new SpeechModelUnavailableException($"The local speech model {model} is not one this server knows.");
        var folder = await cache.EnsureLocalAsync(entry, null, cancellationToken);
        // Loading reads gigabytes for a large model, so it runs off the request thread.
        var session = await Task.Run(() => LocalSpeechSession.Open(entry, folder), cancellationToken);
        if (cancellationToken.IsCancellationRequested)
        {
            // Cancelled while it loaded, which can't be interrupted: nobody is left to dispose it.
            await session.DisposeAsync();
            cancellationToken.ThrowIfCancellationRequested();
        }

        return session;
    }
}
