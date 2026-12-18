using Amazon;
using Amazon.Runtime;
using Amazon.S3;
using ScribeWorks.WebApi.Features.Recordings.Blobs;

namespace ScribeWorks.WebApi.Features.Transcription.Files;

// The model bucket on the blob store's S3 connection, under its own prefix so audio and models never meet. Reads and writes go
// through an S3BlobStore (whole-object puts, ranged reads); deletes need the client itself, which the store doesn't expose.
public sealed class S3ModelBucket : IModelBucket, IDisposable
{
    public const string PREFIX = "models/";

    private readonly S3BlobStore _store;
    private readonly AmazonS3Client _client;
    private readonly string _bucket;
    private readonly string _prefix;

    public S3ModelBucket(S3BlobConnection audioConnection, string? uploadScratchRoot = null)
    {
        var connection = audioConnection with { Prefix = audioConnection.Prefix + PREFIX };
        _bucket = connection.Bucket;
        _prefix = connection.Prefix;
        _store = new S3BlobStore(connection, uploadScratchRoot);
        _client = CreateClient(connection);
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
        => await _store.SaveAsync(Key(modelId, file), content, cancellationToken);

    // S3 answers a delete of a missing key with success.
    public Task DeleteAsync(string modelId, string file, CancellationToken cancellationToken)
        => _client.DeleteObjectAsync(_bucket, _prefix + Key(modelId, file), cancellationToken);

    public void Dispose()
    {
        _store.Dispose();
        _client.Dispose();
    }

    private static string Key(string modelId, string file) => $"{modelId}/{file}";

    private static AmazonS3Client CreateClient(S3BlobConnection connection)
    {
        var config = new AmazonS3Config
        {
            RequestChecksumCalculation = RequestChecksumCalculation.WHEN_REQUIRED,
            ResponseChecksumValidation = ResponseChecksumValidation.WHEN_REQUIRED,
            ForcePathStyle = connection.ForcePathStyle,
        };
        if (connection.ServiceUrl is not null)
        {
            config.ServiceURL = connection.ServiceUrl.ToString();
            config.AuthenticationRegion = connection.Region ?? "us-east-1";
        }
        else
        {
            config.RegionEndpoint = RegionEndpoint.GetBySystemName(connection.Region);
        }

        if (connection.Anonymous)
        {
            return new AmazonS3Client(new AnonymousAWSCredentials(), config);
        }

        return connection.AccessKey is null
            ? new AmazonS3Client(config)
            : new AmazonS3Client(new BasicAWSCredentials(connection.AccessKey, connection.SecretKey), config);
    }
}
