using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Recordings;

// Where audio bytes live. One blob per key; saving the same key again replaces it.
public interface IBlobStore
{
    // Writes the stream to a temp file and moves it over the key, so a reader never sees half a file.
    Task SaveAsync(string key, Stream content, CancellationToken cancellationToken);

    // The absolute path of a saved blob, for streaming it back.
    string PathOf(string key);
}

[RegisterSingleton(For = typeof(IBlobStore))]
public sealed class FileBlobStore(IConfiguration configuration) : IBlobStore
{
    public const string BLOB_PATH_SETTING = "SCRIBEWORKS_BLOB_PATH";

    private const string DEFAULT_PATH = "/data/blobs";

    public async Task SaveAsync(string key, Stream content, CancellationToken cancellationToken)
    {
        var target = PathOf(key);
        Directory.CreateDirectory(Path.GetDirectoryName(target)!);
        var temp = $"{target}.{Guid.NewGuid():N}.tmp";
        try
        {
            await using (var file = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true))
            {
                await content.CopyToAsync(file, cancellationToken);
            }
            File.Move(temp, target, overwrite: true);
        }
        finally
        {
            File.Delete(temp);
        }
    }

    public string PathOf(string key) => Path.GetFullPath(Path.Combine(Root, key));

    // Read at call time so a test host's config override is honoured.
    private string Root => configuration[BLOB_PATH_SETTING] is { Length: > 0 } path ? path : DEFAULT_PATH;
}
