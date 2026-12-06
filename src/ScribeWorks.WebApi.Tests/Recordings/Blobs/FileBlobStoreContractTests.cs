using Microsoft.Extensions.Configuration;
using ScribeWorks.WebApi.Features.Recordings;

namespace ScribeWorks.WebApi.Tests.Recordings.Blobs;

[TestFixture]
public sealed class FileBlobStoreContractTests : BlobStoreContract
{
    private string _root = null!;

    [SetUp]
    public void CreateRoot()
    {
        _root = Path.Combine(Path.GetTempPath(), $"scribe-blob-contract-{Guid.NewGuid():N}");
        Directory.CreateDirectory(_root);
    }

    [TearDown]
    public void DeleteRoot()
    {
        if (Directory.Exists(_root))
        {
            Directory.Delete(_root, recursive: true);
        }
    }

    [Test]
    public async Task Save_WhenStreamFailsMidway_ShouldLeaveNoTempFiles()
    {
        var store = await CreateStoreAsync();
        var previous = Payload(1, 100);
        await store.SaveAsync(Key("tmp-check"), new MemoryStream(previous), CancellationToken.None);

        await Should.ThrowAsync<IOException>(async () =>
            await store.SaveAsync(Key("tmp-check"), new FailingStream(Payload(9, 50_000)), CancellationToken.None));

        Directory.GetFiles(_root, "*.tmp", SearchOption.AllDirectories).ShouldBeEmpty();
    }

    [Test]
    public async Task OpenRead_LastModified_ShouldMatchOpenedFileWhenDiskFileChanges()
    {
        var store = await CreateStoreAsync();
        var key = Key("mtime");
        await store.SaveAsync(key, new MemoryStream([1]), CancellationToken.None);
        var path = Path.Combine(_root, key);
        var opened = (await store.OpenReadAsync(key, CancellationToken.None)).ShouldNotBeNull();
        var original = opened.LastModified;

        await File.WriteAllBytesAsync(path, [9, 9, 9]);
        File.SetLastWriteTimeUtc(path, new DateTime(2018, 6, 1, 12, 0, 0, DateTimeKind.Utc));

        opened.LastModified.ShouldBe(original);
        await opened.DisposeAsync();
    }

    protected override Task<IBlobStore> CreateStoreAsync()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            [FileBlobStore.BLOB_PATH_SETTING] = _root,
        }).Build();
        return Task.FromResult<IBlobStore>(new FileBlobStore(config));
    }
}