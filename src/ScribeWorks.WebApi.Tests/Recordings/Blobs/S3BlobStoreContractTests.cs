using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Recordings.Blobs;

[RequiresTestS3]
[TestFixture]
public sealed class S3BlobStoreContractTests : BlobStoreContract
{
    private S3BlobConnection _connection = null!;
    private S3BlobStore _store = null!;

    [OneTimeSetUp]
    public async Task CreateBucket()
    {
        _connection = await S3TestBuckets.NewBucketAsync();
        _store = new S3BlobStore(_connection);
    }

    [OneTimeTearDown]
    public async Task DeleteBucket()
    {
        _store.Dispose();
        await S3TestBuckets.DeleteBucketAsync(_connection);
    }

    [TearDown]
    public async Task EmptyBucket()
    {
        using var client = S3TestBuckets.CreateClient(_connection);
        string? token = null;
        do
        {
            var listing = await client.ListObjectsV2Async(new Amazon.S3.Model.ListObjectsV2Request
            {
                BucketName = _connection.Bucket,
                ContinuationToken = token,
            });
            foreach (var entry in listing.S3Objects ?? [])
            {
                await client.DeleteObjectAsync(_connection.Bucket, entry.Key);
            }

            token = listing.IsTruncated == true ? listing.NextContinuationToken : null;
        }
        while (token is not null);
    }

    protected override Task<IBlobStore> CreateStoreAsync() => Task.FromResult<IBlobStore>(_store);
}