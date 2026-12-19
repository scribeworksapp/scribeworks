namespace ScribeWorks.WebApi.Features.Transcription.Files;

// The bucket the instances of a cluster share their model files through: one object per file under models/<model id>/<file>.
public interface IModelBucket
{
    Task<bool> ExistsAsync(string modelId, string file, CancellationToken cancellationToken);

    // Copies the file into destination. Throws FileNotFoundException when the bucket doesn't hold it.
    Task DownloadAsync(string modelId, string file, Stream destination, CancellationToken cancellationToken);

    // Stores or replaces the file. A reader sees the old object or the new one whole, so two instances uploading the same file
    // can't corrupt it.
    Task UploadAsync(string modelId, string file, Stream content, CancellationToken cancellationToken);

    // Nothing happens when the bucket doesn't hold the file.
    Task DeleteAsync(string modelId, string file, CancellationToken cancellationToken);
}
