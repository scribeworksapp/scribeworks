using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Recordings.Blobs;

// Buckets on the shared SCRIBEWORKS_TEST_S3 server. Each test class creates its own sw-test-* bucket and deletes it in teardown.
internal static class S3TestBuckets
{
    public static async Task<S3BlobConnection> NewBucketAsync(string prefix = "")
    {
        var bucket = $"sw-test-{Guid.NewGuid():N}"[..40];
        var connection = S3BlobConnection.Parse($"{RequiresTestS3Attribute.ConnectionSettings};bucket={bucket};prefix={prefix}");
        using var client = CreateClient(connection);
        await client.PutBucketAsync(bucket);
        return connection;
    }

    public static async Task DeleteBucketAsync(S3BlobConnection connection)
    {
        using var client = CreateClient(connection);
        string? token = null;
        do
        {
            var listing = await client.ListObjectsV2Async(new ListObjectsV2Request
            {
                BucketName = connection.Bucket,
                ContinuationToken = token,
            });
            foreach (var entry in listing.S3Objects ?? [])
            {
                await client.DeleteObjectAsync(connection.Bucket, entry.Key);
            }

            token = listing.IsTruncated == true ? listing.NextContinuationToken : null;
        }
        while (token is not null);

        await client.DeleteBucketAsync(connection.Bucket);
    }

    public static string ToAppSetting(S3BlobConnection connection)
    {
        var parts = new List<string>();
        if (connection.ServiceUrl is not null)
        {
            parts.Add($"serviceUrl={connection.ServiceUrl}");
        }

        if (connection.Region is not null)
        {
            parts.Add($"region={connection.Region}");
        }

        if (connection.AccessKey is not null)
        {
            parts.Add($"accessKey={connection.AccessKey}");
        }

        if (connection.SecretKey is not null)
        {
            parts.Add($"secretKey={connection.SecretKey}");
        }

        parts.Add($"forcePathStyle={connection.ForcePathStyle}");
        parts.Add($"bucket={connection.Bucket}");
        if (connection.Prefix.Length > 0)
        {
            parts.Add($"prefix={connection.Prefix}");
        }

        if (connection.Anonymous)
        {
            parts.Add("anonymous=true");
        }

        return string.Join(';', parts);
    }

    public static S3BlobConnection AsAnonymous(S3BlobConnection connection)
    {
        if (connection.ServiceUrl is null)
        {
            throw new InvalidOperationException("Anonymous test connections need a serviceUrl.");
        }

        return S3BlobConnection.Parse(
            $"serviceUrl={connection.ServiceUrl};bucket={connection.Bucket};prefix={connection.Prefix};forcePathStyle=true;anonymous=true");
    }

    public static AmazonS3Client CreateClient(S3BlobConnection connection, HttpMessageHandler? handler = null)
    {
        var config = new AmazonS3Config
        {
            ForcePathStyle = connection.ForcePathStyle,
            AuthenticationRegion = connection.Region ?? "us-east-1",
            ServiceURL = connection.ServiceUrl!.ToString(),
        };
        if (handler is not null)
        {
            config.HttpClientFactory = new HandlerFactory(handler);
        }

        if (connection.Anonymous)
        {
            return new AmazonS3Client(new AnonymousAWSCredentials(), config);
        }

        return new AmazonS3Client(new BasicAWSCredentials(connection.AccessKey, connection.SecretKey), config);
    }

    public static async Task<bool> BucketExistsAsync(S3BlobConnection connection)
    {
        using var client = CreateClient(connection);
        var buckets = await client.ListBucketsAsync();
        return buckets.Buckets?.Any(entry => entry.BucketName == connection.Bucket) == true;
    }

    private sealed class HandlerFactory(HttpMessageHandler handler) : HttpClientFactory
    {
        public override HttpClient CreateHttpClient(IClientConfig clientConfig) => new(handler, disposeHandler: false);
    }
}