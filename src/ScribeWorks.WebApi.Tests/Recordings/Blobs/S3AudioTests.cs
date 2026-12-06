using System.Net;
using System.Net.Http.Headers;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Recordings.Blobs;

[RequiresTestS3]
[SetUpFixture]
public class S3AudioBucketSetup
{
    public static S3BlobConnection Connection { get; private set; } = null!;

    [OneTimeSetUp]
    public async Task CreateBucket() => Connection = await S3TestBuckets.NewBucketAsync();

    [OneTimeTearDown]
    public async Task DeleteBucket() => await S3TestBuckets.DeleteBucketAsync(Connection);
}

[RequiresTestS3]
[TestFixture]
public class S3AudioTests : RecordingsFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [BlobStoreSetup.S3_CONNECTION_SETTING] = S3TestBuckets.ToAppSetting(S3AudioBucketSetup.Connection),
    };

    [Test]
    public async Task S3Audio_WhenRangeRequested_ShouldReturn206WithThatSlice()
    {
        var id = await CreateAsync(Client, NewRequest("s3-audio-range"));
        var bytes = new byte[] { 0, 1, 2, 3, 4, 5, 6, 7, 8, 9 };
        (await PutAudioAsync(Client, id, bytes)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var request = new HttpRequestMessage(HttpMethod.Get, $"/api/recordings/{id}/audio");
        request.Headers.Range = new RangeHeaderValue(2, 5);
        var response = await Client.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.PartialContent);
        (await response.Content.ReadAsByteArrayAsync()).ShouldBe([2, 3, 4, 5]);
        response.Content.Headers.ContentRange!.ToString().ShouldBe("bytes 2-5/10");
    }

    [Test]
    public async Task S3Audio_WhenObjectMissing_ShouldReturn404()
    {
        var id = await CreateAsync(Client, NewRequest("s3-audio-missing"));
        (await PutAudioAsync(Client, id, [1, 2, 3])).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        using (var client = S3TestBuckets.CreateClient(S3AudioBucketSetup.Connection))
        {
            await client.DeleteObjectAsync(
                S3AudioBucketSetup.Connection.Bucket,
                S3AudioBucketSetup.Connection.Prefix + id.ToString("N"));
        }

        (await Client.GetAsync($"/api/recordings/{id}/audio")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task S3Save_WhenUploadFails_ShouldKeepTheOldObjectAndDeleteTheTempFile()
    {
        var connection = await S3TestBuckets.NewBucketAsync();
        try
        {
            var tempsBefore = Directory.GetFiles(Path.GetTempPath(), "scribe-s3-*.tmp");
            using var writer = new S3BlobStore(connection);
            var key = Guid.NewGuid().ToString("N");
            var previous = new byte[] { 11, 22, 33 };
            await writer.SaveAsync(key, new MemoryStream(previous), CancellationToken.None);

            using var readOnly = new S3BlobStore(S3TestBuckets.AsAnonymous(connection));
            var failing = new byte[] { 44, 55, 66 };
            await Should.ThrowAsync<Amazon.S3.AmazonS3Exception>(async () =>
                await readOnly.SaveAsync(key, new MemoryStream(failing), CancellationToken.None));

            await using var content = (await writer.OpenReadAsync(key, CancellationToken.None)).ShouldNotBeNull();
            (await ReadAllAsync(content.Content)).ShouldBe(previous);

            Directory.GetFiles(Path.GetTempPath(), "scribe-s3-*.tmp").Except(tempsBefore).ShouldBeEmpty();
        }
        finally
        {
            await S3TestBuckets.DeleteBucketAsync(connection);
        }
    }

    private static async Task<byte[]> ReadAllAsync(Stream stream)
    {
        using var buffer = new MemoryStream();
        await stream.CopyToAsync(buffer);
        return buffer.ToArray();
    }
}