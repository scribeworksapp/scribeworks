namespace ScribeWorks.WebApi.Features.Recordings;

// A blob on local disk for tools that need a path. Disposing removes a copy the store made when deleteOnDispose is true.
public sealed class LocalBlobFile(string path, bool deleteOnDispose = false) : IAsyncDisposable
{
    public string Path { get; } = path;

    private bool _disposed;

    public ValueTask DisposeAsync()
    {
        if (_disposed)
        {
            return ValueTask.CompletedTask;
        }

        _disposed = true;
        if (deleteOnDispose)
        {
            TryDelete(Path);
        }

        return ValueTask.CompletedTask;
    }

    private static void TryDelete(string path)
    {
        try
        {
            if (File.Exists(path))
            {
                File.Delete(path);
            }
        }
        catch (IOException)
        {
            // A leftover temp file is harmless; callers already have what they needed from the path.
        }
    }
}