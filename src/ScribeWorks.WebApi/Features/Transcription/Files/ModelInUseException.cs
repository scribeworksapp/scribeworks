namespace ScribeWorks.WebApi.Features.Transcription.Files;

// Thrown by IModelCache.RemoveAsync while a recording is being transcribed with that model.
public sealed class ModelInUseException(string modelId) : Exception($"The speech model {modelId} is in use by a running transcription.")
{
    public string ModelId { get; } = modelId;
}
