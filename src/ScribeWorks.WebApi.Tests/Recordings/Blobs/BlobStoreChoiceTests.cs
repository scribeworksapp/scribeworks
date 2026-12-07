using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Recordings.Blobs;

[TestFixture]
public class BlobStoreChoiceTests
{
    [Test]
    public async Task BlobStoreChoice_WhenUnset_ShouldUseTheFolder()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        var blobPath = Path.Combine(Path.GetTempPath(), $"sw-blob-choice-{Guid.NewGuid():N}");
        try
        {
            Directory.CreateDirectory(blobPath);
            await using var factory = TestAppFactory.Create(
                dbPath,
                "admin@example.test",
                new Microsoft.Extensions.Time.Testing.FakeTimeProvider(),
                new Dictionary<string, string?> { [FileBlobStore.BLOB_PATH_SETTING] = blobPath });
            _ = factory.Server;
            var stores = factory.Services.GetServices<IBlobStore>().ToList();

            stores.Count.ShouldBe(1);
            stores[0].ShouldBeOfType<FileBlobStore>();
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
            if (Directory.Exists(blobPath))
            {
                Directory.Delete(blobPath, recursive: true);
            }
        }
    }

    [Test]
    [RequiresTestS3]
    public async Task BlobStoreChoice_WhenS3Set_ShouldUseS3()
    {
        var buckets = new S3TestBucketCleanup();
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var connection = await buckets.CreateAsync();
            await using var factory = TestAppFactory.Create(
                dbPath,
                "admin@example.test",
                new Microsoft.Extensions.Time.Testing.FakeTimeProvider(),
                new Dictionary<string, string?> { [BlobStoreSetup.S3_CONNECTION_SETTING] = S3TestBuckets.ToAppSetting(connection) });
            _ = factory.Server;
            var stores = factory.Services.GetServices<IBlobStore>().ToList();

            stores.Count.ShouldBe(1);
            stores[0].ShouldBeOfType<S3BlobStore>();
        }
        finally
        {
            try
            {
                TestAppFactory.DeleteDatabase(dbPath);
            }
            finally
            {
                await buckets.DisposeAllAsync();
            }
        }
    }

    [Test]
    [RequiresTestS3]
    public async Task BlobStoreChoice_WhenBucketIsMissing_ShouldRefuseToStart()
    {
        var bucket = $"sw-test-miss-{Guid.NewGuid():N}"[..40];
        var missing = S3BlobConnection.Parse($"{RequiresTestS3Attribute.ConnectionSettings};bucket={bucket}");
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var failure = Should.Throw<InvalidOperationException>(() =>
            {
                using var factory = TestAppFactory.Create(
                    dbPath,
                    "admin@example.test",
                    new Microsoft.Extensions.Time.Testing.FakeTimeProvider(),
                    new Dictionary<string, string?> { [BlobStoreSetup.S3_CONNECTION_SETTING] = S3TestBuckets.ToAppSetting(missing) });
                _ = factory.Server;
            });

            failure.Message.ShouldContain(S3BlobConnection.SETTING);
            failure.Message.ShouldContain(bucket);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }
}