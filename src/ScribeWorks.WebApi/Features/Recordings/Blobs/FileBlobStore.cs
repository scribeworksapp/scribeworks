using ScribeWorks.WebApi.Features.Recordings.Blobs;

namespace ScribeWorks.WebApi.Features.Recordings;

public sealed class FileBlobStore(IConfiguration configuration) : IBlobStore
{
    public const string BLOB_PATH_SETTING = "SCRIBEWORKS_BLOB_PATH";

    private const string DEFAULT_PATH = "/data/blobs";

    private const int BUFFER_SIZE = 81920;

    // The folder the store keeps audio in. A blank setting means the default.
    public static string RootOf(IConfiguration configuration) =>
        configuration[BLOB_PATH_SETTING] is { Length: > 0 } path ? path : DEFAULT_PATH;

    public async Task<long> SaveAsync(string key, Stream content, CancellationToken cancellationToken)
    {
        var target = PathFor(key);
        Directory.CreateDirectory(Path.GetDirectoryName(target)!);
        var temp = $"{target}.{Guid.NewGuid():N}.tmp";
        try
        {
            long count;
            await using (var file = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None, BUFFER_SIZE, useAsync: true))
            {
                await content.CopyToAsync(file, BUFFER_SIZE, cancellationToken);
                count = file.Length;
            }

            File.Move(temp, target, overwrite: true);
            return count;
        }
        catch
        {
            TryDelete(temp);
            throw;
        }
    }

    public Task<BlobContent?> OpenReadAsync(string key, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var path = PathFor(key);
        FileStream? file = null;
        try
        {
            file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete, BUFFER_SIZE, useAsync: true);
            var lastModified = new DateTimeOffset(File.GetLastWriteTimeUtc(file.SafeFileHandle), TimeSpan.Zero);
            var length = file.Length;
            var stream = new SeekableBlobStream(file, length);
            file = null;
            return Task.FromResult<BlobContent?>(new BlobContent(stream, lastModified));
        }
        catch (FileNotFoundException)
        {
            return Task.FromResult<BlobContent?>(null);
        }
        catch (DirectoryNotFoundException)
        {
            return Task.FromResult<BlobContent?>(null);
        }
        finally
        {
            file?.Dispose();
        }
    }

    public Task<LocalBlobFile> GetLocalFileAsync(string key, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var path = PathFor(key);
        if (!File.Exists(path))
        {
            throw new FileNotFoundException("Blob not found.", path);
        }

        return Task.FromResult(new LocalBlobFile(path));
    }

    public long? FreeBytes()
    {
        var folder = new DirectoryInfo(PathFor(string.Empty));
        while (!folder.Exists && folder.Parent != null)
        {
            folder = folder.Parent;
        }

        return new DriveInfo(folder.FullName).AvailableFreeSpace;
    }

    // Read at call time so a test host's config override is honoured.
    private string Root => RootOf(configuration);

    private string PathFor(string key) => Path.GetFullPath(Path.Combine(Root, key));

    private static void TryDelete(string path)
    {
        try
        {
            File.Delete(path);
        }
        catch (IOException)
        {
            // The save's own error is the one to report; a leftover temp file is harmless.
        }
    }
}