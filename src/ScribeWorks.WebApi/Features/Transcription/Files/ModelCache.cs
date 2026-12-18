using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Files;

// Stand-in: reads this instance's folder only. A model is OnInstance when every file is there, and NotDownloaded otherwise.
// TODO: the cache that downloads, checks sha256, and shares files through the bucket replaces this.
[RegisterSingleton(For = typeof(IModelCache))]
public sealed class ModelCache : IModelCache
{
    public Task<ModelPlace> PlaceAsync(LocalSpeechModel model, CancellationToken cancellationToken)
        => Task.FromResult(SpeechModelFolder.HasAllFiles(model) ? ModelPlace.OnInstance : ModelPlace.NotDownloaded);

    public Task<string> EnsureLocalAsync(LocalSpeechModel model, IProgress<int>? progress, CancellationToken cancellationToken)
        => SpeechModelFolder.HasAllFiles(model)
            ? Task.FromResult(SpeechModelFolder.Of(model))
            : throw new SpeechModelUnavailableException($"The speech model {model.Id} is not in {SpeechModelFolder.Root}.");

    public Task RemoveAsync(LocalSpeechModel model, CancellationToken cancellationToken) => Task.CompletedTask;
}
