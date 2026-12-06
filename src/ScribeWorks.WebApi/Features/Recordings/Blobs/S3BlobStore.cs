using System.Net;
using Amazon;
using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using Amazon.S3.Transfer;
using Amazon.S3.Util;
using ScribeWorks.WebApi.Features.Recordings;

namespace ScribeWorks.WebApi.Features.Recordings.Blobs;

public sealed class S3BlobStore(S3BlobConnection connection) : IBlobStore, IDisposable
{
    private const int BufferSize = 81920;

    private readonly AmazonS3Client _client = CreateClient(connection);

    public S3BlobConnection Connection { get; } = connection;

    public async Task EnsureBucketExistsAsync(CancellationToken cancellationToken)
    {
        if (!await AmazonS3Util.DoesS3BucketExistV2Async(_client, Connection.Bucket))
        {
            throw MissingBucket(null);
        }
    }

    public async Task<long> SaveAsync(string key, Stream content, CancellationToken cancellationToken)
    {
        var objectKey = ObjectKey(key);
        var tempPath = Path.Combine(Path.GetTempPath(), $"scribe-s3-{Guid.NewGuid():N}.tmp");
        try
        {
            await using (var file = new FileStream(tempPath, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None, BufferSize, FileOptions.Asynchronous))
            {
                await content.CopyToAsync(file, BufferSize, cancellationToken);
                var length = file.Length;
                file.Position = 0;
                var transfer = new TransferUtility(_client);
                await transfer.UploadAsync(file, Connection.Bucket, objectKey, cancellationToken);
                return length;
            }
        }
        finally
        {
            TryDelete(tempPath);
        }
    }

    public async Task<BlobContent?> OpenReadAsync(string key, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var objectKey = ObjectKey(key);
        try
        {
            var metadata = await WithBucketCheck(() => _client.GetObjectMetadataAsync(Connection.Bucket, objectKey, cancellationToken));
            var lastModified = metadata.LastModified
                ?? throw new InvalidOperationException("S3 object metadata did not include a last-modified time.");
            var etag = metadata.ETag ?? throw new InvalidOperationException("S3 object metadata did not include an ETag.");
            var length = metadata.ContentLength;
            var stream = new S3RangedBlobStream(_client, Connection.Bucket, objectKey, etag, length, cancellationToken);
            return new BlobContent(stream, new DateTimeOffset(DateTime.SpecifyKind(lastModified, DateTimeKind.Utc), TimeSpan.Zero));
        }
        catch (AmazonS3Exception e) when (e.StatusCode == HttpStatusCode.NotFound)
        {
            if (!await BucketExistsAsync())
            {
                throw MissingBucket(e);
            }

            return null;
        }
    }

    public async Task<LocalBlobFile> GetLocalFileAsync(string key, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var objectKey = ObjectKey(key);
        var tempPath = Path.Combine(Path.GetTempPath(), $"scribe-s3-local-{Guid.NewGuid():N}.tmp");
        try
        {
            var transfer = new TransferUtility(_client);
            await WithBucketCheck(() => transfer.DownloadAsync(tempPath, Connection.Bucket, objectKey, cancellationToken));
            return new LocalBlobFile(tempPath, deleteOnDispose: true);
        }
        catch (AmazonS3Exception e) when (e.StatusCode == HttpStatusCode.NotFound)
        {
            TryDelete(tempPath);
            if (!await BucketExistsAsync())
            {
                throw MissingBucket(e);
            }

            throw new FileNotFoundException("Blob not found.", key);
        }
        catch
        {
            TryDelete(tempPath);
            throw;
        }
    }

    public long? FreeBytes() => null;

    public void Dispose() => _client.Dispose();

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

    private string ObjectKey(string key) => Connection.Prefix + key;

    private async Task<bool> BucketExistsAsync()
        => await AmazonS3Util.DoesS3BucketExistV2Async(_client, Connection.Bucket);

    private async Task<T> WithBucketCheck<T>(Func<Task<T>> call)
    {
        try
        {
            return await call();
        }
        catch (AmazonS3Exception e) when (e.ErrorCode == "NoSuchBucket")
        {
            throw MissingBucket(e);
        }
    }

    private async Task WithBucketCheck(Func<Task> call)
    {
        try
        {
            await call();
        }
        catch (AmazonS3Exception e) when (e.ErrorCode == "NoSuchBucket")
        {
            throw MissingBucket(e);
        }
    }

    private InvalidOperationException MissingBucket(Exception? inner)
        => new($"The S3 bucket '{Connection.Bucket}' does not exist. Create it before using {S3BlobConnection.SETTING}.", inner);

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
            // The save's own error is the one to report; a leftover temp file is harmless.
        }
    }
}