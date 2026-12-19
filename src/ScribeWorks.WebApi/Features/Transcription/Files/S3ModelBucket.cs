using Amazon.S3;
using Amazon.S3.Transfer;
using ScribeWorks.WebApi.Features.Recordings.Blobs;

namespace ScribeWorks.WebApi.Features.Transcription.Files;

// The model bucket on the blob store's S3 connection, under its own prefix so audio and models never meet. Reads go through an
// S3BlobStore (ranged, with its bucket check). Uploads go straight to the client: the store first copies what it is given to a
// scratch file, and a model of several gigabytes is already a file here.
public sealed class S3ModelBucket : IModelBucket, IDisposable
{
    public const string PREFIX = "models/";

    private readonly S3BlobStore _store;
    private readonly AmazonS3Client _client;
    private readonly string _bucket;
    private readonly string _prefix;

    public S3ModelBucket(S3BlobConnection audioConnection)
    {
        var connection = audioConnection with { Prefix = audioConnection.Prefix + PREFIX };
        _bucket = connection.Bucket;
        _prefix = connection.Prefix;
        _client = S3BlobStore.CreateClient(connection);
        _store = new S3BlobStore(connection, _client);
    }

    public async Task<bool> ExistsAsync(string modelId, string file, CancellationToken cancellationToken)
    {
        await using var content = await _store.OpenReadAsync(Key(modelId, file), cancellationToken);
        return content is not null;
    }

    public async Task DownloadAsync(string modelId, string file, Stream destination, CancellationToken cancellationToken)
    {
        await using var content = await _store.OpenReadAsync(Key(modelId, file), cancellationToken)
            ?? throw new FileNotFoundException("The bucket does not hold this model file.", Key(modelId, file));
        await content.Content.CopyToAsync(destination, 1 << 20, cancellationToken);
    }

    public async Task UploadAsync(string modelId, string file, Stream content, CancellationToken cancellationToken)
    {
        using var transfer = new TransferUtility(_client);
        await transfer.UploadAsync(content, _bucket, _prefix + Key(modelId, file), cancellationToken);
    }

    // S3 answers a delete of a missing key with success.
    public Task DeleteAsync(string modelId, string file, CancellationToken cancellationToken)
        => _client.DeleteObjectAsync(_bucket, _prefix + Key(modelId, file), cancellationToken);

    public void Dispose()
    {
        _store.Dispose();
        _client.Dispose();
    }

    private static string Key(string modelId, string file) => $"{modelId}/{file}";
}
