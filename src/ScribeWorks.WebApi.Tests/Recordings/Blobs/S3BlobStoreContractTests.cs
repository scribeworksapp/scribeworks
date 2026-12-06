using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Recordings.Blobs;

[RequiresTestS3]
[TestFixture]
public sealed class S3BlobStoreContractTests : BlobStoreContract
{
    private S3TestBucketCleanup _buckets = null!;
    private S3BlobConnection _connection = null!;
    private S3BlobStore _store = null!;

    [SetUp]
    public async Task CreateBucket()
    {
        _buckets = new S3TestBucketCleanup();
        _connection = await _buckets.CreateAsync();
        _store = new S3BlobStore(_connection);
    }

    [TearDown]
    public async Task DeleteBucket()
    {
        try
        {
            _store.Dispose();
        }
        catch
        {
            // The bucket delete must still run.
        }

        await _buckets.DisposeAllAsync();
    }

    protected override Task<IBlobStore> CreateStoreAsync() => Task.FromResult<IBlobStore>(_store);
}