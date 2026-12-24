using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Recordings.Blobs;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Admin;

// A whole server on Postgres with a bucket and no SCRIBEWORKS_VOICE_KEYS_DIR.
[TestFixture]
[RequiresTestS3]
[PostgresOnly("On SQLite the voice keys stay in a folder beside the database, with or without a bucket.")]
public class KeysInBucketTests
{
    private const string ADMIN_EMAIL = "admin@example.test";

    [Test]
    public async Task On_WithABucketAndNoKeyFolder_ShouldTurnOn()
    {
        await WithAppAsync(async (admin, _) =>
        {
            var answer = await admin.PutAsJsonAsync(
                "/api/admin/voice-profiles",
                new { enabled = true, policyUrl = "https://example.test/retention-policy", checklist = true, unusedMonths = 12 });

            answer.StatusCode.ShouldBe(HttpStatusCode.OK);
            var view = (await answer.Content.ReadFromJsonAsync<JsonNode>())!;
            view["enabled"]!.GetValue<bool>().ShouldBeTrue();
            view["keyStoreReady"]!.GetValue<bool>().ShouldBeTrue();
            view["keyStoreLabel"].ShouldBeNull();
        });
    }

    [Test]
    public async Task View_WhenTheBucketCannotBeUsed_ShouldSayWhatToCheck()
    {
        await WithAppAsync(async (admin, bucket) =>
        {
            using var client = S3TestBuckets.CreateClient(bucket);
            await client.DeleteBucketAsync(bucket.Bucket);
            try
            {
                var view = (await admin.GetFromJsonAsync<JsonNode>("/api/admin/voice-profiles"))!;

                view["keyStoreReady"]!.GetValue<bool>().ShouldBeFalse();
                view["keyStoreLabel"]!.GetValue<string>().ShouldContain("read and write under voice-keys/");
            }
            finally
            {
                await client.PutBucketAsync(bucket.Bucket);
            }
        });
    }

    private static Task WithAppAsync(Func<HttpClient, S3BlobConnection, Task> run)
        => S3TestBucketCleanup.WithAsync(async buckets =>
        {
            var bucket = await buckets.CreateAsync();
            var dbPath = TestAppFactory.NewDatabasePath();
            try
            {
                await using var factory = TestAppFactory.Create(
                    dbPath,
                    ADMIN_EMAIL,
                    new FakeTimeProvider(new DateTimeOffset(2026, 1, 2, 3, 4, 5, TimeSpan.Zero)),
                    new Dictionary<string, string?> { [BlobStoreSetup.S3_CONNECTION_SETTING] = S3TestBuckets.ToAppSetting(bucket) });
                using var admin = factory.CreateClient();
                admin.DefaultRequestHeaders.Add(TestAuthHandler.HEADER, await new TestUsers(factory.Services, ADMIN_EMAIL).AdminAsync());
                await run(admin, bucket);
            }
            finally
            {
                TestAppFactory.DeleteDatabase(dbPath);
            }
        });
}
