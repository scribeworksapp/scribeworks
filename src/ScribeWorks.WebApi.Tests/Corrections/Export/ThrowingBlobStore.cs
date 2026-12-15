using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Blobs;

namespace ScribeWorks.WebApi.Tests.Corrections.Export;

// Holds one real file under the key "good" and fails every other key with an IOException, as a store with a broken disk would.
public sealed class ThrowingBlobStore(string goodPath) : IBlobStore
{
    public Task<long> SaveAsync(string key, Stream content, CancellationToken cancellationToken) => throw new NotSupportedException();

    public Task<BlobContent?> OpenReadAsync(string key, CancellationToken cancellationToken) => throw new NotSupportedException();

    public Task<LocalBlobFile> GetLocalFileAsync(string key, CancellationToken cancellationToken)
        => key == "good" ? Task.FromResult(new LocalBlobFile(goodPath)) : throw new IOException("The disk failed.");

    public long? FreeBytes() => null;
}
