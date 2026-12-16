using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Blobs;

namespace ScribeWorks.WebApi.Tests.Corrections.Export;

// The real blob store, except that handing out one key's file fails with an IOException, as a store with a broken disk would.
public sealed class FailingBlobStore(IBlobStore inner, string failingKey) : IBlobStore
{
    public Task<long> SaveAsync(string key, Stream content, CancellationToken cancellationToken) => inner.SaveAsync(key, content, cancellationToken);

    public Task<BlobContent?> OpenReadAsync(string key, CancellationToken cancellationToken) => inner.OpenReadAsync(key, cancellationToken);

    public Task<LocalBlobFile> GetLocalFileAsync(string key, CancellationToken cancellationToken)
        => key == failingKey ? throw new IOException("The disk failed.") : inner.GetLocalFileAsync(key, cancellationToken);

    public long? FreeBytes() => inner.FreeBytes();
}
