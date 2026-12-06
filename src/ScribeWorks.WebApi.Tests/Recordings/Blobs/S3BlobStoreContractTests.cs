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

    [Test]
    public void Dispose_WhenScratchRootSupplied_ShouldDeleteOnlyTheStoreSubdirectory()
    {
        var root = Path.Combine(Path.GetTempPath(), $"scribe-s3-root-{Guid.NewGuid():N}");
        Directory.CreateDirectory(root);
        var sentinel = Path.Combine(root, "sentinel.txt");
        File.WriteAllText(sentinel, "stay");

        using (var store = new S3BlobStore(_connection, root))
        {
            store.Connection.Bucket.ShouldNotBeEmpty();
        }

        File.Exists(sentinel).ShouldBeTrue();
        Directory.GetFiles(root).ShouldBe([sentinel]);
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