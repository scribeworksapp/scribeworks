using Amazon.S3.Model;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Tests.Recordings.Blobs;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Data;

// The key ring in the S3 bucket: Postgres settings with a bucket and no key folder. The database is never opened.
[TestFixture]
[RequiresTestS3]
public class VoicePrintsBucketTests
{
    private static readonly float[] PRINT = [0.6f, 0.8f];

    [Test]
    public async Task KeyStore_OnPostgresWithABucket_ShouldKeepOneKeyUnderVoiceKeys()
    {
        await S3TestBucketCleanup.WithAsync(async buckets =>
        {
            var bucket = await buckets.CreateAsync("team-a/");
            using var prints = Build(bucket);

            prints.IsKeyStoreReady.ShouldBeTrue();
            prints.Unprotect(prints.Protect(PRINT)).ShouldBe(PRINT);

            var key = (await KeysInAsync(bucket)).ShouldHaveSingleItem();
            key.ShouldStartWith("team-a/voice-keys/key-");
            key.ShouldEndWith(".xml");
        });
    }

    [Test]
    public async Task KeyStore_TwoInstancesOnOneBucket_ShouldReadEachOthersPrints()
    {
        await S3TestBucketCleanup.WithAsync(async buckets =>
        {
            var bucket = await buckets.CreateAsync();
            using var first = Build(bucket);
            using var second = Build(bucket);

            second.TryUnprotect(first.Protect(PRINT)).ShouldBe(PRINT);
            first.TryUnprotect(second.Protect(PRINT)).ShouldBe(PRINT);
            (await KeysInAsync(bucket)).Count.ShouldBe(1);
        });
    }

    [Test]
    public async Task KeyStore_WhenTheBucketAppearsLater_ShouldBecomeReady()
    {
        await S3TestBucketCleanup.WithAsync(async buckets =>
        {
            var bucket = S3BlobConnection.Parse($"{RequiresTestS3Attribute.ConnectionSettings};bucket=sw-test-late-{Guid.NewGuid():N}");
            using var prints = Build(bucket);

            prints.IsKeyStoreReady.ShouldBeFalse();
            prints.UsesBucket.ShouldBeTrue();
            Should.Throw<InvalidOperationException>(() => prints.Protect(PRINT));

            using var client = S3TestBuckets.CreateClient(bucket);
            await client.PutBucketAsync(bucket.Bucket);
            buckets.Register(bucket);
            prints.IsKeyStoreReady.ShouldBeTrue();
        });
    }

    // What docs/voice-profiles.md tells an operator who moves from a folder to the bucket.
    [Test]
    public async Task KeyStore_WithKeysCopiedFromAFolder_ShouldReadItsPrints()
    {
        await S3TestBucketCleanup.WithAsync(async buckets =>
        {
            var folder = Directory.CreateTempSubdirectory("scribe-works-voice-keys-");
            try
            {
                using var inFolder = new VoicePrints(
                    new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { [VoicePrints.KEYS_DIR_SETTING] = folder.FullName }).Build(),
                    NullLogger<VoicePrints>.Instance);
                var stored = inFolder.Protect(PRINT);
                var bucket = await buckets.CreateAsync();
                using var client = S3TestBuckets.CreateClient(bucket);
                foreach (var file in folder.GetFiles("key-*.xml"))
                {
                    await client.PutObjectAsync(new PutObjectRequest { BucketName = bucket.Bucket, Key = $"voice-keys/{file.Name}", FilePath = file.FullName });
                }

                using var inBucket = Build(bucket);

                inBucket.TryUnprotect(stored).ShouldBe(PRINT);
            }
            finally
            {
                folder.Delete(recursive: true);
            }
        });
    }

    private static VoicePrints Build(S3BlobConnection bucket)
        => new(
            new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["SCRIBEWORKS_DB_CONNECTION"] = "Host=localhost;Database=unused",
                [BlobStoreSetup.S3_CONNECTION_SETTING] = S3TestBuckets.ToAppSetting(bucket),
            }).Build(),
            NullLogger<VoicePrints>.Instance);

    private static async Task<List<string>> KeysInAsync(S3BlobConnection bucket)
    {
        using var client = S3TestBuckets.CreateClient(bucket);
        var listing = await client.ListObjectsV2Async(new ListObjectsV2Request { BucketName = bucket.Bucket });
        return [.. (listing.S3Objects ?? []).Select(entry => entry.Key)];
    }
}
