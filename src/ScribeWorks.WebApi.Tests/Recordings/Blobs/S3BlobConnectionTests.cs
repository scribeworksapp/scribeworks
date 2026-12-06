using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Recordings.Blobs;

[TestFixture]
public class S3BlobConnectionTests
{
    [Test]
    public void Parse_WhenEverySettingIsGiven_ShouldReadThemAll()
    {
        var connection = S3BlobConnection.Parse("bucket=audio;serviceUrl=http://rustfs:9000;accessKey=ak;secretKey=sk;forcePathStyle=true;prefix=scribeworks/");

        connection.ShouldBe(new S3BlobConnection("audio", null, new Uri("http://rustfs:9000"), "ak", "sk", true, "scribeworks/"));
    }

    [Test]
    public void Parse_WhenAnonymous_ShouldLeaveTheKeysOut()
    {
        var connection = S3BlobConnection.Parse("bucket=audio;serviceUrl=http://s3.internal;forcePathStyle=true;anonymous=true");

        connection.Anonymous.ShouldBeTrue();
        connection.AccessKey.ShouldBeNull();
        connection.SecretKey.ShouldBeNull();
        connection.ForcePathStyle.ShouldBeTrue();
    }

    [Test]
    public void Parse_WhenOnlyBucketAndRegionAreGiven_ShouldUseTheDefaultCredentialChain()
    {
        var connection = S3BlobConnection.Parse("bucket=audio;region=ap-southeast-1");

        connection.AccessKey.ShouldBeNull();
        connection.SecretKey.ShouldBeNull();
        connection.ForcePathStyle.ShouldBeFalse();
        connection.Prefix.ShouldBeEmpty();
    }

    [TestCase("region=eu-west-1", "needs a bucket")]
    [TestCase("bucket=b", "needs a region or a serviceUrl")]
    [TestCase("bucket=b;region=r;accessKey=ak", "together, or neither")]
    [TestCase("bucket=b;region=r;color=red", "unknown setting 'color'")]
    [TestCase("bucket=b;serviceUrl=ftp://x", "not an http(s) URL")]
    [TestCase("bucket=b;region=r;forcePathStyle=maybe", "not true or false")]
    [TestCase("bucket=b;region=r;forcePathStyle=", "not true or false")]
    [TestCase("bucket=b;region=r;anonymous=maybe", "anonymous that is not true or false")]
    [TestCase("bucket=b;region=r;anonymous=", "not true or false")]
    [TestCase("bucket=b;region=r;anonymous=true;accessKey=ak;secretKey=sk", "together with accessKey")]
    [TestCase("bucket=b;serviceUrl=http://user:pass@rustfs:9000", "must not include credentials")]
    public void Parse_WhenUnusable_ShouldNameTheProblem(string text, string expected)
    {
        var failure = Should.Throw<FormatException>(() => S3BlobConnection.Parse(text));

        failure.Message.ShouldContain(expected);
    }

    [Test]
    public void ToString_WhenThereIsASecretKey_ShouldNotPrintIt()
    {
        var text = S3BlobConnection.Parse("bucket=b;region=r;accessKey=ak;secretKey=very-secret").ToString();

        text.ShouldNotContain("very-secret");
        text.ShouldContain("accessKey=ak");
    }

    [Test]
    public void ToString_WhenServiceUrlHasAQuery_ShouldOmitTheQuery()
    {
        var connection = S3BlobConnection.Parse("bucket=b;serviceUrl=http://rustfs:9000/data?token=hidden");

        connection.ToString().ShouldBe("bucket=b;region=;serviceUrl=http://rustfs:9000/data;accessKey=;secretKey=;forcePathStyle=False;prefix=;anonymous=False");
    }

    [Test]
    [RequiresTestS3]
    public async Task Startup_WhenBucketIsMissing_ShouldThrow()
    {
        var bucket = $"sw-test-miss-{Guid.NewGuid():N}"[..40];
        var connection = S3BlobConnection.Parse($"{RequiresTestS3Attribute.ConnectionSettings};bucket={bucket}");
        using var store = new S3BlobStore(connection);

        var failure = await Should.ThrowAsync<InvalidOperationException>(async () => await store.EnsureBucketExistsAsync(CancellationToken.None));

        failure.Message.ShouldContain(S3BlobConnection.SETTING);
        failure.Message.ShouldContain(bucket);
    }

    [Test]
    [RequiresTestS3]
    public async Task Startup_WhenAccessIsDenied_ShouldThrow()
    {
        var owned = await S3TestBuckets.NewBucketAsync();
        try
        {
            var denied = S3BlobConnection.Parse(
                $"{RequiresTestS3Attribute.ConnectionSettings};bucket={owned.Bucket};accessKey=wrong-key;secretKey=wrong-secret");
            using var store = new S3BlobStore(denied);

            var failure = await Should.ThrowAsync<InvalidOperationException>(async () => await store.EnsureBucketExistsAsync(CancellationToken.None));

            failure.Message.ShouldContain(S3BlobConnection.SETTING);
            failure.Message.ShouldContain(owned.Bucket);
        }
        finally
        {
            await S3TestBuckets.DeleteBucketAsync(owned);
        }
    }
}