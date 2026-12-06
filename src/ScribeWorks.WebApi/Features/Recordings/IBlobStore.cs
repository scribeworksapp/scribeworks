namespace ScribeWorks.WebApi.Features.Recordings;

// Where audio bytes live. One blob per key; saving the same key again replaces it.
public interface IBlobStore
{
    // Stores or replaces the blob and returns the bytes stored. content may be non-seekable with no known length (an HTTP
    // request body). All or nothing: on any failure the previous blob, if any, is untouched, and a reader sees the old or
    // the new blob whole.
    Task<long> SaveAsync(string key, Stream content, CancellationToken cancellationToken);

    // Null when the key holds nothing. The caller disposes it.
    Task<BlobContent?> OpenReadAsync(string key, CancellationToken cancellationToken);

    // A file on local disk holding the blob, for tools that need a path (ffmpeg). Disposing it removes any copy the store
    // made; the folder store returns its own file and removes nothing. Throws FileNotFoundException when the key holds nothing.
    Task<LocalBlobFile> GetLocalFileAsync(string key, CancellationToken cancellationToken);

    // Free bytes where the blobs live, or null when the store has no fixed limit (S3).
    long? FreeBytes();
}