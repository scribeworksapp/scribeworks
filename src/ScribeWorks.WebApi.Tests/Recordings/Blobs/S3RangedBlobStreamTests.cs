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
        var connection = await S3TestBuckets.NewBucketAsync();
        try
        {
            using var store = new S3BlobStore(connection);
            var bytes = new byte[] { 1, 2, 3, 4, 5 };
            await store.SaveAsync("cancel", new MemoryStream(bytes), CancellationToken.None);

            await using var content = (await store.OpenReadAsync("cancel", CancellationToken.None)).ShouldNotBeNull();
            using var cancelled = new CancellationTokenSource();
            await cancelled.CancelAsync();

            await Should.ThrowAsync<OperationCanceledException>(() =>
                content.Content.ReadAsync(new byte[2].AsMemory(0, 2), cancelled.Token).AsTask());

            var scratch = new byte[2];
            await content.Content.ReadExactlyAsync(scratch.AsMemory(0, 2), CancellationToken.None);
        }
        finally
        {
            await S3TestBuckets.DeleteBucketAsync(connection);
        }
    }

    [Test]
    public async Task ReadAsync_WhenByteArrayOverload_ShouldReturnBytes()
    {
        var connection = await S3TestBuckets.NewBucketAsync();
        try
        {
            using var store = new S3BlobStore(connection);
            var bytes = new byte[] { 9, 8, 7, 6 };
            await store.SaveAsync("arr", new MemoryStream(bytes), CancellationToken.None);

            await using var content = (await store.OpenReadAsync("arr", CancellationToken.None)).ShouldNotBeNull();
            var scratch = new byte[bytes.Length];
            var read = await content.Content.ReadAsync(scratch, 0, scratch.Length, CancellationToken.None);

            read.ShouldBe(bytes.Length);
            scratch.ShouldBe(bytes);
        }
        finally
        {
            await S3TestBuckets.DeleteBucketAsync(connection);
        }
    }
}