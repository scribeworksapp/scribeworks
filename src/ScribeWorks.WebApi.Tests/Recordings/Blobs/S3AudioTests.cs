using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Recordings.Blobs;

[RequiresTestS3]
[TestFixture]
public class S3AudioTests
{
    private const string AdminEmail = "admin@example.test";
    private readonly FakeTimeProvider _clock = new(new DateTimeOffset(2026, 1, 2, 3, 4, 5, TimeSpan.Zero));

    [Test]
    public async Task S3Audio_WhenRangeRequested_ShouldReturn206WithThatSlice()
    {
        await WithBucketAndClientAsync(async (client, _) =>
        {
            var id = await CreateRecordingAsync(client, "s3-audio-range");
            var bytes = new byte[] { 0, 1, 2, 3, 4, 5, 6, 7, 8, 9 };
            (await PutAudioAsync(client, id, bytes)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

            var request = new HttpRequestMessage(HttpMethod.Get, $"/api/recordings/{id}/audio");
            request.Headers.Range = new RangeHeaderValue(2, 5);
            var response = await client.SendAsync(request);

            response.StatusCode.ShouldBe(HttpStatusCode.PartialContent);
            (await response.Content.ReadAsByteArrayAsync()).ShouldBe([2, 3, 4, 5]);
            response.Content.Headers.ContentRange!.ToString().ShouldBe("bytes 2-5/10");
        });
    }

    [Test]
    public async Task S3Audio_WhenObjectMissing_ShouldReturn404()
    {
        await WithBucketAndClientAsync(async (client, connection) =>
        {
            var id = await CreateRecordingAsync(client, "s3-audio-missing");
            (await PutAudioAsync(client, id, [1, 2, 3])).StatusCode.ShouldBe(HttpStatusCode.NoContent);
            using (var s3 = S3TestBuckets.CreateClient(connection))
            {
                await s3.DeleteObjectAsync(connection.Bucket, connection.Prefix + id.ToString("N"));
            }

            (await client.GetAsync($"/api/recordings/{id}/audio")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        });
    }

    [Test]
    public async Task S3Save_WhenUploadFails_ShouldKeepTheOldObjectAndDeleteTheTempFile()
    {
        var buckets = new S3TestBucketCleanup();
        try
        {
            var connection = await buckets.CreateAsync();
            using var writer = new S3BlobStore(connection);
            var key = Guid.NewGuid().ToString("N");
            var previous = new byte[] { 11, 22, 33 };
            await writer.SaveAsync(key, new MemoryStream(previous), CancellationToken.None);

            var dirsBefore = Directory.GetDirectories(Path.GetTempPath(), "scribe-s3-*");
            using var readOnly = new S3BlobStore(S3TestBuckets.AsAnonymous(connection));
            var failScratch = Directory.GetDirectories(Path.GetTempPath(), "scribe-s3-*").Except(dirsBefore).ShouldHaveSingleItem();
            var failing = new byte[] { 44, 55, 66 };
            await Should.ThrowAsync<Amazon.S3.AmazonS3Exception>(async () =>
                await readOnly.SaveAsync(key, new MemoryStream(failing), CancellationToken.None));

            Directory.GetFiles(failScratch).ShouldBeEmpty();

            await using var content = (await writer.OpenReadAsync(key, CancellationToken.None)).ShouldNotBeNull();
            (await ReadAllAsync(content.Content)).ShouldBe(previous);
        }
        finally
        {
            await buckets.DisposeAllAsync();
        }
    }

    private async Task WithBucketAndClientAsync(Func<HttpClient, S3BlobConnection, Task> run)
    {
        var buckets = new S3TestBucketCleanup();
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var connection = await buckets.CreateAsync();
            await using var factory = TestAppFactory.Create(
                dbPath,
                AdminEmail,
                _clock,
                new Dictionary<string, string?> { [BlobStoreSetup.S3_CONNECTION_SETTING] = S3TestBuckets.ToAppSetting(connection) });
            using var client = factory.CreateClient();
            client.DefaultRequestHeaders.Add(TestAuthHandler.HEADER, AdminEmail);
            await run(client, connection);
        }
        finally
        {
            try
            {
                TestAppFactory.DeleteDatabase(dbPath);
            }
            finally
            {
                await buckets.DisposeAllAsync();
            }
        }
    }

    private static async Task<Guid> CreateRecordingAsync(HttpClient client, string externalId)
    {
        var request = new CreateRecordingRequest(
            "plaud",
            "Plaud NotePin",
            externalId,
            "Plaud · 5 Dec 07:15",
            new DateTimeOffset(2026, 12, 5, 7, 15, 0, TimeSpan.FromHours(7)),
            3_723_000,
            "Pixel 9",
            "en",
            "whisper-small",
            [
                new SegmentInput(0, 4200, "Okay, let's start with the roadmap."),
            ],
            CopiedAt: new DateTimeOffset(2026, 12, 5, 8, 12, 0, TimeSpan.FromHours(7)),
            TranscribedAt: new DateTimeOffset(2026, 12, 5, 8, 29, 0, TimeSpan.FromHours(7)));
        var response = await client.PostAsJsonAsync("/api/recordings", request);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
    }

    private static Task<HttpResponseMessage> PutAudioAsync(HttpClient client, Guid id, byte[] bytes, string contentType = "audio/mp4")
    {
        var content = new ByteArrayContent(bytes);
        content.Headers.TryAddWithoutValidation("Content-Type", contentType);
        return client.PutAsync($"/api/recordings/{id}/audio", content);
    }

    private static async Task<byte[]> ReadAllAsync(Stream stream)
    {
        using var buffer = new MemoryStream();
        await stream.CopyToAsync(buffer);
        return buffer.ToArray();
    }
}