namespace ScribeWorks.WebApi.Features.Recordings;

// A blob opened for reading. The caller disposes it (or the stream it exposes).
public sealed record BlobContent(Stream Content, DateTimeOffset LastModified) : IAsyncDisposable
{
    private bool _disposed;

    public ValueTask DisposeAsync()
    {
        if (_disposed)
        {
            return ValueTask.CompletedTask;
        }

        _disposed = true;
        Content.Dispose();
        return ValueTask.CompletedTask;
    }
}