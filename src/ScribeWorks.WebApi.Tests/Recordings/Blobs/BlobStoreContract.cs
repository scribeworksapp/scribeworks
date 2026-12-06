using System.Text;
using ScribeWorks.WebApi.Features.Recordings;

namespace ScribeWorks.WebApi.Tests.Recordings.Blobs;

// What every IBlobStore does, whatever keeps its bytes (C1).
[TestFixture]
public abstract class BlobStoreContract
{
    private string _prefix = "";

    protected abstract Task<IBlobStore> CreateStoreAsync();

    [SetUp]
    public void UseOwnPrefix() => _prefix = Guid.NewGuid().ToString("N");

    [Test]
    public async Task Save_WhenNewKey_ShouldReadSameBytes()
    {
        var store = await CreateStoreAsync();
        var bytes = Payload(1, 12_000);

        await store.SaveAsync(Key("a"), new MemoryStream(bytes), CancellationToken.None);

        await using var content = (await store.OpenReadAsync(Key("a"), CancellationToken.None)).ShouldNotBeNull();
        (await ReadAllAsync(content.Content)).ShouldBe(bytes);
    }

    [Test]
    public async Task Save_ShouldReturnLength()
    {
        var store = await CreateStoreAsync();
        var bytes = Payload(2, 4_096);

        var length = await store.SaveAsync(Key("len"), new MemoryStream(bytes), CancellationToken.None);

        length.ShouldBe(bytes.Length);
    }

    [Test]
    public async Task Save_WhenStreamIsNotSeekable_ShouldWork()
    {
        var store = await CreateStoreAsync();
        var bytes = Payload(3, 512);

        await store.SaveAsync(Key("raw"), new NonSeekableStream(bytes), CancellationToken.None);

        await using var content = (await store.OpenReadAsync(Key("raw"), CancellationToken.None)).ShouldNotBeNull();
        (await ReadAllAsync(content.Content)).ShouldBe(bytes);
    }

    [Test]
    public async Task Save_WhenKeyExists_ShouldReplace()
    {
        var store = await CreateStoreAsync();
        await store.SaveAsync(Key("a"), new MemoryStream(Payload(1, 40)), CancellationToken.None);
        var second = Payload(2, 90);

        await store.SaveAsync(Key("a"), new MemoryStream(second), CancellationToken.None);

        await using var content = (await store.OpenReadAsync(Key("a"), CancellationToken.None)).ShouldNotBeNull();
        (await ReadAllAsync(content.Content)).ShouldBe(second);
    }

    [Test]
    public async Task Save_WhenStreamFailsMidway_ShouldKeepPreviousBlob()
    {
        var store = await CreateStoreAsync();
        var previous = Payload(1, 2_000);
        await store.SaveAsync(Key("a"), new MemoryStream(previous), CancellationToken.None);

        var midway = Payload(9, 50_000);
        await Should.ThrowAsync<IOException>(async () => await store.SaveAsync(Key("a"), new FailingStream(midway), CancellationToken.None));
        await Should.ThrowAsync<IOException>(async () => await store.SaveAsync(Key("fresh"), new FailingStream(midway), CancellationToken.None));

        await using var content = (await store.OpenReadAsync(Key("a"), CancellationToken.None)).ShouldNotBeNull();
        (await ReadAllAsync(content.Content)).ShouldBe(previous);
        content.Content.Length.ShouldBe(previous.Length);
        (await store.OpenReadAsync(Key("fresh"), CancellationToken.None)).ShouldBeNull();
    }

    [Test]
    public async Task OpenRead_WhenKeyMissing_ShouldReturnNull()
    {
        var store = await CreateStoreAsync();

        (await store.OpenReadAsync(Key("missing"), CancellationToken.None)).ShouldBeNull();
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
    public async Task OpenRead_WhenBufferReadAsync_ShouldReturnBytes()
    {
        var store = await CreateStoreAsync();
        var bytes = Payload(12, 64);
        await store.SaveAsync(Key("buffer-read-async"), new MemoryStream(bytes), CancellationToken.None);

        await using var content = (await store.OpenReadAsync(Key("buffer-read-async"), CancellationToken.None)).ShouldNotBeNull();
        var scratch = new byte[bytes.Length];
        var offset = 0;
        while (offset < scratch.Length)
        {
            var read = await content.Content.ReadAsync(scratch, offset, scratch.Length - offset, CancellationToken.None);
            if (read == 0)
            {
                break;
            }

            offset += read;
        }

        offset.ShouldBe(bytes.Length);
        scratch.ShouldBe(bytes);
    }

    [Test]
    public async Task OpenRead_WhenSeekToMiddle_ShouldReturnSlice()
    {
        var store = await CreateStoreAsync();
        var bytes = Payload(4, 1_000);
        await store.SaveAsync(Key("slice"), new MemoryStream(bytes), CancellationToken.None);

        await using var content = (await store.OpenReadAsync(Key("slice"), CancellationToken.None)).ShouldNotBeNull();
        content.Content.Seek(400, SeekOrigin.Begin);
        var slice = new byte[200];
        await content.Content.ReadExactlyAsync(slice);

        slice.ShouldBe(bytes.AsSpan(400, 200).ToArray());
    }

    [Test]
    public async Task OpenRead_Length_ShouldMatchSize()
    {
        var store = await CreateStoreAsync();
        var bytes = Payload(5, 777);
        await store.SaveAsync(Key("size"), new MemoryStream(bytes), CancellationToken.None);

        await using var content = (await store.OpenReadAsync(Key("size"), CancellationToken.None)).ShouldNotBeNull();

        content.Content.Length.ShouldBe(bytes.Length);
    }

    [Test]
    public async Task OpenRead_WhenDisposedTwice_ShouldNotThrow()
    {
        var store = await CreateStoreAsync();
        await store.SaveAsync(Key("dispose"), new MemoryStream(Payload(6, 10)), CancellationToken.None);
        var content = await store.OpenReadAsync(Key("dispose"), CancellationToken.None);

        await content!.DisposeAsync();
        await Should.NotThrowAsync(async () => await content.DisposeAsync());
    }

    [Test]
    public async Task OpenRead_WhenContentStreamDisposedTwice_ShouldNotThrow()
    {
        var store = await CreateStoreAsync();
        await store.SaveAsync(Key("stream-dispose"), new MemoryStream(Payload(10, 8)), CancellationToken.None);
        var content = (await store.OpenReadAsync(Key("stream-dispose"), CancellationToken.None)).ShouldNotBeNull();

        await content.Content.DisposeAsync();
        await Should.NotThrowAsync(async () => await content.Content.DisposeAsync());
        await Should.NotThrowAsync(async () => await content.DisposeAsync());
    }

    [Test]
    public async Task GetLocalFile_ShouldHoldSameBytesAndLeaveStoreBlobAfterDispose()
    {
        var store = await CreateStoreAsync();
        var bytes = Payload(7, 300);
        await store.SaveAsync(Key("local"), new MemoryStream(bytes), CancellationToken.None);

        await using (var local = await store.GetLocalFileAsync(Key("local"), CancellationToken.None))
        {
            (await File.ReadAllBytesAsync(local.Path)).ShouldBe(bytes);
        }

        await using var content = (await store.OpenReadAsync(Key("local"), CancellationToken.None)).ShouldNotBeNull();
        (await ReadAllAsync(content.Content)).ShouldBe(bytes);
    }

    [Test]
    public async Task LocalFile_WhenCopiedAndDisposed_ShouldDeleteCopy()
    {
        var store = await CreateStoreAsync();
        await store.SaveAsync(Key("copy"), new MemoryStream(Payload(8, 16)), CancellationToken.None);
        await using var fromStore = await store.GetLocalFileAsync(Key("copy"), CancellationToken.None);
        var copyPath = Path.Combine(Path.GetTempPath(), $"sw-blob-copy-{Guid.NewGuid():N}");
        File.Copy(fromStore.Path, copyPath);

        await using (var local = new LocalBlobFile(copyPath, deleteOnDispose: true))
        {
            File.Exists(local.Path).ShouldBeTrue();
        }

        File.Exists(copyPath).ShouldBeFalse();
    }

    [Test]
    public async Task GetLocalFile_WhenKeyMissing_ShouldThrow()
    {
        var store = await CreateStoreAsync();

        await Should.ThrowAsync<FileNotFoundException>(async () => await store.GetLocalFileAsync(Key("gone"), CancellationToken.None));
    }

    protected string Key(string name) => $"{_prefix}/{name}";

    protected static byte[] Payload(int seed, int length)
    {
        var bytes = new byte[length];
        new Random(seed).NextBytes(bytes);
        return bytes;
    }

    protected static async Task<byte[]> ReadAllAsync(Stream stream)
    {
        using var buffer = new MemoryStream();
        await stream.CopyToAsync(buffer);
        return buffer.ToArray();
    }
}