using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Files;

// The model files of a cluster: this instance's disk first, then the bucket (D6).
public interface IModelCache
{
    Task<ModelPlace> PlaceAsync(LocalSpeechModel model, CancellationToken cancellationToken);

    // Brings the files to this instance's disk (from the bucket when they are there) and returns the folder that holds them.
    Task<string> EnsureLocalAsync(LocalSpeechModel model, IProgress<int>? progress, CancellationToken cancellationToken);

    // Removes the files from this instance and the bucket. Throws ModelInUseException while a recording runs the model.
    Task RemoveAsync(LocalSpeechModel model, CancellationToken cancellationToken);
}

// Background downloads the admin asked for.
public interface IModelDownloads
{
    void Start(string modelId);

    // The percent of a running download, or null when none runs.
    int? Progress(string modelId);
}
