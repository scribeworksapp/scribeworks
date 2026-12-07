using System.Text;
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
    public async Task OpenRead_WhenSyncRead_ShouldReturnBytes()
    {
        var store = await CreateStoreAsync();
        var bytes = Payload(11, 64);
        await store.SaveAsync(Key("sync-read"), new MemoryStream(bytes), CancellationToken.None);

        await using var content = (await store.OpenReadAsync(Key("sync-read"), CancellationToken.None)).ShouldNotBeNull();
        using var reader = new BinaryReader(content.Content, Encoding.UTF8, leaveOpen: true);

        reader.ReadBytes(bytes.Length).ShouldBe(bytes);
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
    [Platform(Exclude = "Win")]
    public async Task OpenRead_WhenSymlink_ShouldMatchTargetFileTime()
    {
        var store = await CreateStoreAsync();
        var key = Key("sym-link");
        var targetPath = Path.Combine(_root, $"{Key("sym-target")}.bin");
        Directory.CreateDirectory(Path.GetDirectoryName(targetPath)!);
        await File.WriteAllBytesAsync(targetPath, [7, 8, 9]);
        var targetTime = new DateTime(2020, 5, 5, 12, 0, 0, DateTimeKind.Utc);
        File.SetLastWriteTimeUtc(targetPath, targetTime);

        var linkPath = Path.Combine(_root, key);
        Directory.CreateDirectory(Path.GetDirectoryName(linkPath)!);
        File.CreateSymbolicLink(linkPath, targetPath);
        var linkTime = new DateTime(2010, 1, 1, 8, 0, 0, DateTimeKind.Utc);
        File.SetLastWriteTimeUtc(linkPath, linkTime);

        var pathLookup = File.GetLastWriteTimeUtc(linkPath);
        pathLookup.ShouldNotBe(targetTime);
        pathLookup.ShouldBe(linkTime);

        await using var opened = (await store.OpenReadAsync(key, CancellationToken.None)).ShouldNotBeNull();
        opened.LastModified.ShouldBe(new DateTimeOffset(targetTime, TimeSpan.Zero));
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