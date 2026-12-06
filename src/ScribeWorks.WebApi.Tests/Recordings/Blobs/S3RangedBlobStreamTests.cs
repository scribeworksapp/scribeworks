using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Recordings.Blobs;

[RequiresTestS3]
[TestFixture]
public class S3RangedBlobStreamTests
{
    [Test]
    public async Task ReadAsync_WhenCancelledBeforeRead_ShouldThrowAndLeaveNoResponse()
    {
        var buckets = new S3TestBucketCleanup();
        try
        {
            var (store, content) = await OpenForReadAsync(buckets);
            using var _ = store;
            await using var _content = content;
            using var cancelled = new CancellationTokenSource();
            await cancelled.CancelAsync();

            await Should.ThrowAsync<OperationCanceledException>(() =>
                content.Content.ReadAsync(new byte[2].AsMemory(0, 2), cancelled.Token).AsTask());

            var scratch = new byte[2];
            await content.Content.ReadExactlyAsync(scratch.AsMemory(0, 2), CancellationToken.None);
        }
        finally
        {
            await buckets.DisposeAllAsync();
        }
    }

    [Test]
    public async Task ReadAsync_WhenByteArrayOverload_ShouldReturnBytes()
    {
        var buckets = new S3TestBucketCleanup();
        try
        {
            var (store, content) = await OpenForReadAsync(buckets);
            using var _ = store;
            await using var _content = content;
            var bytes = new byte[] { 1, 2, 3, 4, 5 };
            var scratch = new byte[bytes.Length];
            var read = await content.Content.ReadAsync(scratch, 0, scratch.Length, CancellationToken.None);

            read.ShouldBe(bytes.Length);
            scratch.ShouldBe(bytes);
        }
        finally
        {
            await buckets.DisposeAllAsync();
        }
    }

    [Test]
    public async Task ReadAsync_WhenCancelledDuringOpen_ShouldDisposeTheResponseBody()
    {
        var buckets = new S3TestBucketCleanup();
        try
        {
            var opened = await OpenForReadAsyncWithGate(buckets);
            using var client = opened.client;
            using var store = opened.store;
            await using var content = opened.content;
            var gate = opened.gate;
            using var cancelled = new CancellationTokenSource();
            var read = Task.Run(async () => await content.Content.ReadAsync(new byte[2].AsMemory(0, 2), cancelled.Token));
            await gate.EnteredGate.Task;
            await cancelled.CancelAsync();
            (await Should.ThrowAsync<Exception>(async () => await read)).ShouldBeAssignableTo<OperationCanceledException>();
        }
        finally
        {
            await buckets.DisposeAllAsync();
        }
    }

    [Test]
    public async Task ReadAsync_WhenDisposedDuringOpen_ShouldDisposeTheLateResponseBody()
    {
        var buckets = new S3TestBucketCleanup();
        try
        {
            var opened = await OpenForReadAsyncWithGate(buckets);
            using var client = opened.client;
            using var store = opened.store;
            var content = opened.content;
            var gate = opened.gate;
            var read = Task.Run(async () => await content.Content.ReadAsync(new byte[2].AsMemory(0, 2), CancellationToken.None));
            await gate.EnteredGate.Task;
            await content.Content.DisposeAsync();
            gate.ReleaseGate.SetResult();
            (await Should.ThrowAsync<Exception>(async () => await read)).ShouldBeAssignableTo<ObjectDisposedException>();

            gate.LastBody.ShouldNotBeNull();
            gate.LastBody.BodyDisposed.ShouldBeTrue();
        }
        finally
        {
            await buckets.DisposeAllAsync();
        }
    }

    [Test]
    public async Task ReadAsync_WhenBodyReadFails_ShouldDisposeTheResponseBody()
    {
        var buckets = new S3TestBucketCleanup();
        try
        {
            var connection = await buckets.CreateAsync();
            using (var seed = new S3BlobStore(connection))
            {
                await seed.SaveAsync("fail-body", new MemoryStream([9, 8, 7]), CancellationToken.None);
            }

            var failing = new S3TestHttpHandlers.FailingGetObjectHandler(new HttpClientHandler());
            using var client = S3TestBuckets.CreateClient(connection, failing);
            using var store = new S3BlobStore(connection, client);
            await using var content = (await store.OpenReadAsync("fail-body", CancellationToken.None)).ShouldNotBeNull();
            await Should.ThrowAsync<IOException>(() => content.Content.ReadAsync(new byte[1].AsMemory(), CancellationToken.None).AsTask());
            failing.LastBody.ShouldNotBeNull();
            failing.LastBody.BodyDisposed.ShouldBeTrue();
        }
        finally
        {
            await buckets.DisposeAllAsync();
        }
    }

    private static async Task<(S3BlobStore store, BlobContent content)> OpenForReadAsync(S3TestBucketCleanup buckets)
    {
        var connection = await buckets.CreateAsync();
        var store = new S3BlobStore(connection);
        await store.SaveAsync("plain", new MemoryStream([1, 2, 3, 4, 5]), CancellationToken.None);
        var content = (await store.OpenReadAsync("plain", CancellationToken.None)).ShouldNotBeNull();
        return (store, content);
    }

    private static async Task<(S3BlobStore store, BlobContent content, S3TestHttpHandlers.GateGetObjectHandler gate, Amazon.S3.AmazonS3Client client)> OpenForReadAsyncWithGate(
        S3TestBucketCleanup buckets)
    {
        var connection = await buckets.CreateAsync();
        using (var seed = new S3BlobStore(connection))
        {
            await seed.SaveAsync("gated", new MemoryStream([1, 2, 3, 4, 5]), CancellationToken.None);
        }

        var gate = new S3TestHttpHandlers.GateGetObjectHandler(new HttpClientHandler());
        var client = S3TestBuckets.CreateClient(connection, gate);
        var store = new S3BlobStore(connection, client);
        var content = (await store.OpenReadAsync("gated", CancellationToken.None)).ShouldNotBeNull();
        return (store, content, gate, client);
    }
}