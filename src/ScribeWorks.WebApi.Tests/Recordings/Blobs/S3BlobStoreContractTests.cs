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

    [SetUp]
    public async Task CreateBucket()
    {
        _connection = await S3TestBuckets.NewBucketAsync();
        _store = new S3BlobStore(_connection);
    }

    [TearDown]
    public async Task DeleteBucket()
    {
        _store.Dispose();
        await S3TestBuckets.DeleteBucketAsync(_connection);
    }

    protected override Task<IBlobStore> CreateStoreAsync() => Task.FromResult<IBlobStore>(_store);
}