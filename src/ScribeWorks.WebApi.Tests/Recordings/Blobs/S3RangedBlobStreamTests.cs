using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Recordings.Blobs;

[RequiresTestS3]
[TestFixture]
[CancelAfter(90_000)]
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
    public async Task ReadAsync_WhenCancelledAsGetReturns_ShouldDisposeTheResponseBody()
    {
        var buckets = new S3TestBucketCleanup();
        try
        {
            var connection = await buckets.CreateAsync();
            using (var seed = new S3BlobStore(connection))
            {
                await seed.SaveAsync("cancel-return", new MemoryStream([1, 2, 3, 4, 5]), CancellationToken.None);
            }

            var handler = new S3TestHttpHandlers.CancelWhenGetReturnsHandler(new HttpClientHandler());
            using var client = S3TestBuckets.CreateClient(connection, handler);
            using var store = new S3BlobStore(connection, client);
            await using var content = (await store.OpenReadAsync("cancel-return", CancellationToken.None)).ShouldNotBeNull();
            using var cancelled = new CancellationTokenSource();
            try
            {
                var read = Task.Run(
                    async () => await content.Content.ReadAsync(new byte[2].AsMemory(0, 2), cancelled.Token),
                    CancellationToken.None);
                await handler.BodyReady.Task;
                await cancelled.CancelAsync();
                (await Should.ThrowAsync<Exception>(async () => await read)).ShouldBeAssignableTo<OperationCanceledException>();

                handler.ReturnedBody.ShouldNotBeNull();
                handler.ReturnedBody.BodyDisposed.ShouldBeTrue();
            }
            finally
            {
                handler.ContinueAfterBodyReady.TrySetResult();
            }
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

    [Test]
    public async Task ReadAsync_AfterSeek_ShouldIssueANewRangedGet()
    {
        var buckets = new S3TestBucketCleanup();
        try
        {
            var connection = await buckets.CreateAsync();
            using (var seed = new S3BlobStore(connection))
            {
                await seed.SaveAsync("seek-range", new MemoryStream([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), CancellationToken.None);
            }

            var recording = new S3TestHttpHandlers.RecordingGetObjectHandler(new HttpClientHandler());
            using var client = S3TestBuckets.CreateClient(connection, recording);
            using var store = new S3BlobStore(connection, client);
            await using var content = (await store.OpenReadAsync("seek-range", CancellationToken.None)).ShouldNotBeNull();
            var first = new byte[2];
            await content.Content.ReadExactlyAsync(first.AsMemory(), CancellationToken.None);
            first.ShouldBe([0, 1]);

            content.Content.Seek(5, SeekOrigin.Begin);

            var second = new byte[2];
            await content.Content.ReadExactlyAsync(second.AsMemory(), CancellationToken.None);
            second.ShouldBe([5, 6]);

            recording.RangeHeaders.Count.ShouldBe(2);
            recording.RangeHeaders[0].ShouldBe("bytes=0-");
            recording.RangeHeaders[1].ShouldBe("bytes=5-");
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
}