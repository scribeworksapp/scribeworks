using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Tests.Support;
using NUnit.Framework;

namespace ScribeWorks.WebApi.Tests.Recordings.Blobs;

[TestFixture]
public class S3TestBucketCleanupTests
{
    [Test]
    [RequiresTestS3]
    public async Task DisposeAllAsync_WhenTestFailedAndCleanupFails_ShouldRethrowOriginal()
    {
        var buckets = new S3TestBucketCleanup();
        buckets.Register(S3BlobConnection.Parse($"{RequiresTestS3Attribute.ConnectionSettings};bucket=sw-test-cleanup-missing"));

        var failure = new AssertionException("original assertion message");
        var rethrown = await Should.ThrowAsync<AssertionException>(async () => await buckets.DisposeAllAsync(failure));
        rethrown.Message.ShouldContain("original assertion message");
    }

    [Test]
    [RequiresTestS3]
    public async Task DisposeAllAsync_WhenTestPassedAndCleanupFails_ShouldThrow()
    {
        var buckets = new S3TestBucketCleanup();
        buckets.Register(S3BlobConnection.Parse($"{RequiresTestS3Attribute.ConnectionSettings};bucket=sw-test-cleanup-missing"));

        var failure = await Should.ThrowAsync<AggregateException>(async () => await buckets.DisposeAllAsync());

        failure.Message.ShouldContain("could not be deleted");
    }
}