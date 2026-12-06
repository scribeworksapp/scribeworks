using System.Data.Common;
using System.Net;
using System.Text;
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
    [TestCase("bucket=b;region=r;forcePathStyle=\"\"", "not true or false")]
    [TestCase("bucket=b;region=r;anonymous=maybe", "anonymous that is not true or false")]
    [TestCase("bucket=b;region=r;anonymous=true;accessKey=ak;secretKey=sk", "together with accessKey")]
    [TestCase("bucket=b;serviceUrl=http://user:pass@rustfs:9000", "must not include credentials")]
    [TestCase("bucket=\" \";region=r", "bucket that is empty")]
    [TestCase("bucket=\"\";region=r", "bucket that is empty")]
    [TestCase("bucket=b;region=r;secretKey=\" \"", "secretKey that is empty")]
    [TestCase("bucket=b;region=r;serviceUrl=\"\"", "serviceUrl that is empty")]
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
    public void Parse_WhenQuotedValuesContainSemicolons_ShouldReadThem()
    {
        var connection = S3BlobConnection.Parse("bucket=b;region=r;accessKey=ak;secretKey=\"s;ecret\";prefix=\"pre;fix\"");

        connection.SecretKey.ShouldBe("s;ecret");
        connection.Prefix.ShouldBe("pre;fix");
    }

    [Test]
    public void Parse_WhenQuotedValuesContainEquals_ShouldReadThem()
    {
        var connection = S3BlobConnection.Parse("bucket=b;region=r;accessKey=ak;secretKey=\"s=ecret\";prefix=\"a=b\"");

        connection.SecretKey.ShouldBe("s=ecret");
        connection.Prefix.ShouldBe("a=b");
    }

    [TestCase("bucket=b;region=r;forcePathStyle=", false)]
    [TestCase("bucket=b;region=r;forcePathStyle=  ", false)]
    [TestCase("bucket=b;region=r;anonymous=", false)]
    [TestCase("bucket=b;region=r;anonymous=  ", false)]
    public void Parse_WhenBooleanKeyHasNoValue_ShouldUseTheDefault(string text, bool expected)
    {
        var connection = S3BlobConnection.Parse(text);

        connection.ForcePathStyle.ShouldBe(expected);
        connection.Anonymous.ShouldBe(expected);
    }

    [TestCase("bucket=b;region=r;forcePathStyle= true", true)]
    [TestCase("bucket=b;region=r; forcePathStyle=true", true)]
    [TestCase("bucket=b;region=r;forcePathStyle=TRUE", true)]
    [TestCase("bucket=b;region=r;anonymous=FALSE", false)]
    public void Parse_WhenBooleanHasSurroundingWhitespaceOrMixedCase_ShouldParse(string text, bool expectedForcePathStyle)
    {
        var connection = S3BlobConnection.Parse(text);

        if (text.Contains("anonymous=", StringComparison.OrdinalIgnoreCase))
        {
            connection.Anonymous.ShouldBe(expectedForcePathStyle);
        }
        else
        {
            connection.ForcePathStyle.ShouldBe(expectedForcePathStyle);
        }
    }

    [Test]
    public void ConnectionStringBuilder_WhenBooleanKeyHasNoValue_DropsTheKey()
    {
        var builder = new DbConnectionStringBuilder
        {
            ConnectionString = "bucket=b;region=r;forcePathStyle=;anonymous=  ",
        };

        builder.Keys.Cast<string>().Any(name => name.Equals("forcePathStyle", StringComparison.OrdinalIgnoreCase)).ShouldBeFalse();
        builder.Keys.Cast<string>().Any(name => name.Equals("anonymous", StringComparison.OrdinalIgnoreCase)).ShouldBeFalse();
    }

    [Test]
    [RequiresTestS3]
    public async Task Startup_WhenListReturnsAccessDenied_ShouldThrow()
    {
        var connection = S3BlobConnection.Parse($"{RequiresTestS3Attribute.ConnectionSettings};bucket=denied-probe");
        var handler = new S3TestHttpHandlers.InterceptListObjectsHandler(new HttpClientHandler())
        {
            ListObjectsResponse = ListObjectsXmlError(HttpStatusCode.Forbidden, S3TestHttpHandlers.AccessDeniedXml),
        };
        using var client = S3TestBuckets.CreateClient(connection, handler);
        using var store = new S3BlobStore(connection, client);

        var failure = await Should.ThrowAsync<InvalidOperationException>(async () => await store.EnsureBucketExistsAsync(CancellationToken.None));

        failure.Message.ShouldContain(S3BlobConnection.SETTING);
        failure.Message.ShouldContain(connection.Bucket);
    }

    [Test]
    [RequiresTestS3]
    public async Task Startup_WhenListReturnsPermanentRedirect_ShouldThrow()
    {
        var connection = S3BlobConnection.Parse($"{RequiresTestS3Attribute.ConnectionSettings};bucket=redirect-probe");
        var handler = new S3TestHttpHandlers.InterceptListObjectsHandler(new HttpClientHandler())
        {
            ListObjectsResponse = ListObjectsXmlError(HttpStatusCode.MovedPermanently, S3TestHttpHandlers.PermanentRedirectXml),
        };
        using var client = S3TestBuckets.CreateClient(connection, handler);
        using var store = new S3BlobStore(connection, client);

        var failure = await Should.ThrowAsync<InvalidOperationException>(async () => await store.EnsureBucketExistsAsync(CancellationToken.None));

        failure.Message.ShouldContain(S3BlobConnection.SETTING);
        failure.Message.ShouldContain(connection.Bucket);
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
        var buckets = new S3TestBucketCleanup();
        try
        {
            var owned = await buckets.CreateAsync();
            var denied = S3BlobConnection.Parse(
                $"{RequiresTestS3Attribute.ConnectionSettings};bucket={owned.Bucket};accessKey=wrong-key;secretKey=wrong-secret");
            using var store = new S3BlobStore(denied);

            var failure = await Should.ThrowAsync<InvalidOperationException>(async () => await store.EnsureBucketExistsAsync(CancellationToken.None));

            failure.Message.ShouldContain(S3BlobConnection.SETTING);
            failure.Message.ShouldContain(owned.Bucket);
        }
        finally
        {
            await buckets.DisposeAllAsync();
        }
    }

    [Test]
    [RequiresTestS3]
    public async Task Cleanup_WhenSetupFailsAfterBucketCreation_ShouldStillDeleteTheBucket()
    {
        var buckets = new S3TestBucketCleanup();
        S3BlobConnection? connection = null;
        try
        {
            connection = await buckets.CreateAsync();
            throw new InvalidOperationException("setup failed");
        }
        catch (InvalidOperationException)
        {
            // Expected
        }
        finally
        {
            await buckets.DisposeAllAsync();
        }

        (await S3TestBuckets.BucketExistsAsync(connection!)).ShouldBeFalse();
    }

    private static HttpResponseMessage ListObjectsXmlError(HttpStatusCode status, string xml)
        => new(status)
        {
            Content = new StringContent(xml, Encoding.UTF8, "application/xml"),
        };
}