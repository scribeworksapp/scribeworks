using System.Diagnostics;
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
    public async Task OpenRead_WhenReplacedAtomically_ShouldKeepOpenedLastModified()
    {
        var store = await CreateStoreAsync();
        var key = Key("atomic-mtime");
        var original = Payload(12, 16);
        await store.SaveAsync(key, new MemoryStream(original), CancellationToken.None);
        var path = Path.Combine(_root, key);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);

        var originalTime = new DateTime(2019, 3, 4, 5, 6, 7, DateTimeKind.Utc);
        File.SetLastWriteTimeUtc(path, originalTime);

        await using var opened = (await store.OpenReadAsync(key, CancellationToken.None)).ShouldNotBeNull();
        opened.LastModified.ShouldBe(new DateTimeOffset(originalTime, TimeSpan.Zero));
        opened.Content.Length.ShouldBe(original.Length);
        (await ReadAllAsync(opened.Content)).ShouldBe(original);

        var replacement = Payload(13, 24);
        var temp = $"{path}.{Guid.NewGuid():N}.swap";
        await File.WriteAllBytesAsync(temp, replacement);
        var replacementTime = new DateTime(2024, 8, 9, 10, 11, 12, DateTimeKind.Utc);
        File.SetLastWriteTimeUtc(temp, replacementTime);
        File.Move(temp, path, overwrite: true);

        opened.LastModified.ShouldBe(new DateTimeOffset(originalTime, TimeSpan.Zero));
        opened.Content.Length.ShouldBe(original.Length);
        opened.Content.Seek(0, SeekOrigin.Begin);
        (await ReadAllAsync(opened.Content)).ShouldBe(original);
        (await File.ReadAllBytesAsync(path)).ShouldBe(replacement);
        File.GetLastWriteTimeUtc(path).ShouldBe(replacementTime);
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
        SetSymlinkTimeUtc(linkPath, linkTime);

        var pathLookup = File.GetLastWriteTimeUtc(linkPath);
        if (pathLookup == targetTime)
        {
            Assert.Ignore("Path-based mtime follows the symlink target on this host; handle vs path cannot be distinguished.");
        }

        await using var opened = (await store.OpenReadAsync(key, CancellationToken.None)).ShouldNotBeNull();
        opened.LastModified.ShouldBe(new DateTimeOffset(targetTime, TimeSpan.Zero));
        pathLookup.ShouldNotBe(targetTime);
    }

    protected override Task<IBlobStore> CreateStoreAsync()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            [FileBlobStore.BLOB_PATH_SETTING] = _root,
        }).Build();
        return Task.FromResult<IBlobStore>(new FileBlobStore(config));
    }

    private static void SetSymlinkTimeUtc(string linkPath, DateTime utc)
    {
        var formatted = utc.ToString("yyyy-MM-dd HH:mm:ss", System.Globalization.CultureInfo.InvariantCulture);
        using var process = Process.Start(new ProcessStartInfo
        {
            FileName = "touch",
            Arguments = $"-h -d \"{formatted}\" \"{linkPath}\"",
            RedirectStandardError = true,
            RedirectStandardOutput = true,
            UseShellExecute = false,
        });
        process.ShouldNotBeNull();
        process.WaitForExit();
        process.ExitCode.ShouldBe(0, $"touch -h failed: {process.StandardError.ReadToEnd()}");
    }
}