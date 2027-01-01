using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Amazon.S3.Model;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Tests.Backups.Admin;
using ScribeWorks.WebApi.Tests.Backups.Copying.Database;
using ScribeWorks.WebApi.Tests.Backups.Support;
using ScribeWorks.WebApi.Tests.Recordings.Blobs;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Backups.Restore.Journeys;

// A server is filled, backed up and lost, and a new one is made from the backup alone.
[TestFixture]
public class RestoreJourneyTests
{
    private const string SCHEMA = "scribe";

    private const string SECOND_PASSPHRASE = "a second, quite different passphrase";

    private const string IN_BUCKET =
        "Audio in your S3 bucket is not included. Protect the bucket itself, for example with versioning.";

    [Test]
    [SqliteOnly("Sign-in keys are on disk, and the database is one file, with SQLite only.")]
    public async Task Restore_WhenSqliteAndFolderAudio_ShouldBringBackEverythingButVoicePrints()
    {
        using var replacement = new ReplacementServer();
        var openRouter = Journey.OpenRouter();
        Person person;
        DateTimeOffset now;
        string databaseKey;
        using (var host = await Journey.StartAsync(configureServices: s => Journey.UseOpenRouter(s, Journey.OpenRouter())))
        {
            person = await Journey.FillAsync(host);
            await VoiceSeed.AddPersonAsync(host, "speaker@example.test");
            host.Services.GetRequiredService<VoicePrints>().Protect([1f]);
            var voiceFolder = Path.Combine(DataProtectionSetup.KeysFolderOf(host.DbPath), "voice-prints");
            var voiceKeys = Directory.GetFiles(voiceFolder, "*.xml").Select(path => Path.GetFileName(path)).ToList();
            voiceKeys.ShouldNotBeEmpty();
            (await Journey.VoiceRowsAsync(host.Services)).ShouldBe((1, 1));
            await BackupsApi.SaveAsync(host, BackupsApi.Folder(host));

            var run = await Journey.BackUpNowAsync(host);

            var entries = (await host.ReadArchiveAsync(run.DatabaseObjectKey!)).Keys.ToList();
            entries.ShouldContain(name => name.StartsWith("keys/", StringComparison.Ordinal));
            entries.ShouldNotContain(name => name.Contains("voice-prints", StringComparison.Ordinal));
            entries.ShouldNotContain(name => voiceKeys.Contains(Path.GetFileName(name)));
            databaseKey = run.DatabaseObjectKey!;
            now = host.Clock.GetUtcNow();
            Journey.CopyFolder(host.DestinationFolder, replacement.Download);
        }

        var copy = await replacement.DecryptDatabaseAsync(databaseKey);
        replacement.PutSqlite(copy);
        (await replacement.SqliteScalarAsync("PRAGMA journal_mode")).ShouldBe("delete");
        (await replacement.SqliteScalarAsync("PRAGMA journal_mode=WAL")).ShouldBe("wal");
        (await replacement.SqliteScalarAsync("PRAGMA integrity_check")).ShouldBe("ok");
        await replacement.SwitchScheduleOffAsync();
        var restored = await replacement.RestoreAudioAsync();
        restored.Code.ShouldBe(0, restored.Text);
        replacement.Start(now, configureServices: s => Journey.UseOpenRouter(s, openRouter));

        (await replacement.SqliteScalarAsync("PRAGMA journal_mode")).ShouldBe("wal");
        using var stranger = Journey.Browser(replacement.Factory, null);
        (await stranger.GetFromJsonAsync<JsonNode>("/api/me"))!["signedIn"]!.GetValue<bool>().ShouldBeFalse();
        using var browser = Journey.Browser(replacement.Factory, person.Cookie);
        var me = await browser.GetFromJsonAsync<JsonNode>("/api/me");
        me!["signedIn"]!.GetValue<bool>().ShouldBeTrue();
        me["email"]!.GetValue<string>().ShouldBe(Journey.PERSON_EMAIL);
        (await Journey.AudioAsync(browser, person.FirstId)).ShouldBe(person.FirstAudio);
        (await Journey.AudioAsync(browser, person.SecondId)).ShouldBe(person.SecondAudio);
        await Journey.ShouldFindByWordAsync(replacement.Factory, person.AgentToken, person.FirstId);
        using var admin = await replacement.AdminAsync();
        var check = await admin.PostAsJsonAsync("/api/settings/ai/openrouter/check", new { providerId = person.ProviderId });
        check.EnsureSuccessStatusCode();
        openRouter.Requests.ShouldContain($"GET {Ai.Providers.ProviderStubs.KEY_PATH} Bearer {Journey.PROVIDER_KEY}");
        (await Journey.VoiceRowsAsync(replacement.Factory.Services)).ShouldBe((0, 0));
        var restoredVoiceFolder = Path.Combine(DataProtectionSetup.KeysFolderOf(replacement.DbPath), "voice-prints");
        Directory.Exists(restoredVoiceFolder).ShouldBeFalse();
    }

    [Test]
    [RequiresTestPostgres]
    [RequiresTestS3]
    public async Task Restore_WhenPostgresInAnotherSchema_ShouldBringBackTheDatabaseAndAudioFromS3()
    {
        var bucket = await S3TestBuckets.NewBucketAsync();
        try
        {
            using var replacement = new ReplacementServer();
            var source = new NpgsqlConnectionStringBuilder(TestPostgresDatabases.CreateEmpty());
            await ExecuteAsync(source.ConnectionString, $"CREATE SCHEMA \"{SCHEMA}\"");
            source.SearchPath = SCHEMA;
            var openRouter = Journey.OpenRouter();
            Person person;
            DateTimeOffset now;
            string databaseKey;
            using (var host = await Journey.StartAsync(
                new() { [DatabaseProviders.ConnectionSetting] = source.ConnectionString },
                s => Journey.UseOpenRouter(s, Journey.OpenRouter())))
            {
                person = await Journey.FillAsync(host);
                await VoiceSeed.AddPersonAsync(host, "speaker@example.test");
                (await Journey.VoiceRowsAsync(host.Services)).ShouldBe((1, 1));
                var settings = BackupsApi.S3(bucket.SecretKey);
                settings["bucket"] = bucket.Bucket;
                settings["endpointUrl"] = bucket.ServiceUrl!.ToString();
                settings["accessKeyId"] = bucket.AccessKey;
                await BackupsApi.SaveAsync(host, settings);

                var run = await Journey.BackUpNowAsync(host);

                databaseKey = run.DatabaseObjectKey!;
                databaseKey.ShouldStartWith("scribeworks/");
                now = host.Clock.GetUtcNow();
            }

            await DownloadAsync(bucket, "scribeworks/", replacement.Download);
            var dump = await replacement.DecryptDatabaseAsync(databaseKey["scribeworks/".Length..]);
            await replacement.PutPostgresAsync(dump, SCHEMA);
            await replacement.SwitchScheduleOffAsync();
            var restored = await replacement.RestoreAudioAsync();
            restored.Code.ShouldBe(0, restored.Text);
            replacement.Start(now, configureServices: s => Journey.UseOpenRouter(s, openRouter));

            using var browser = Journey.Browser(replacement.Factory, person.Cookie);
            (await Journey.AudioAsync(browser, person.FirstId)).ShouldBe(person.FirstAudio);
            (await Journey.AudioAsync(browser, person.SecondId)).ShouldBe(person.SecondAudio);
            await Journey.ShouldFindByWordAsync(replacement.Factory, person.AgentToken, person.FirstId);
            using var admin = await replacement.AdminAsync();
            var check = await admin.PostAsJsonAsync("/api/settings/ai/openrouter/check", new { providerId = person.ProviderId });
            check.EnsureSuccessStatusCode();
            openRouter.Requests.ShouldContain($"GET {Ai.Providers.ProviderStubs.KEY_PATH} Bearer {Journey.PROVIDER_KEY}");
            (await Journey.VoiceRowsAsync(replacement.Factory.Services)).ShouldBe((0, 0));
        }
        finally
        {
            await S3TestBuckets.DeleteBucketAsync(bucket);
        }
    }

    [Test]
    [RequiresTestS3]
    public async Task Restore_WhenAudioIsInS3_ShouldNotHoldAudioAndSayItOnThePage()
    {
        var bucket = await S3TestBuckets.NewBucketAsync();
        try
        {
            using var replacement = new ReplacementServer();
            var audioInS3 = new Dictionary<string, string?>
            {
                [BlobStoreSetup.S3_CONNECTION_SETTING] = S3TestBuckets.ToAppSetting(bucket),
            };
            Person person;
            DateTimeOffset now;
            string databaseKey;
            using (var host = await Journey.StartAsync(audioInS3, s => Journey.UseOpenRouter(s, Journey.OpenRouter())))
            {
                person = await Journey.FillAsync(host);
                (await ObjectsAsync(bucket, "")).Count.ShouldBe(2);
                await BackupsApi.SaveAsync(host, BackupsApi.Folder(host));

                var run = await Journey.BackUpNowAsync(host);

                ShouldSayAudioIsInS3(await BackupsApi.PageAsync(host));
                databaseKey = run.DatabaseObjectKey!;
                host.Keys().ShouldBe([databaseKey]);
                now = host.Clock.GetUtcNow();
                Journey.CopyFolder(host.DestinationFolder, replacement.Download);
            }

            await replacement.RestoreDatabaseAsync(databaseKey);
            await replacement.SwitchScheduleOffAsync();
            replacement.Start(now, audioInS3);

            using var browser = Journey.Browser(replacement.Factory, person.Cookie);
            (await Journey.AudioAsync(browser, person.FirstId)).ShouldBe(person.FirstAudio);
            (await Journey.AudioAsync(browser, person.SecondId)).ShouldBe(person.SecondAudio);
            using var admin = await replacement.AdminAsync();
            ShouldSayAudioIsInS3((await admin.GetFromJsonAsync<JsonNode>(BackupsApi.API))!);
        }
        finally
        {
            await S3TestBuckets.DeleteBucketAsync(bucket);
        }
    }

    [Test]
    public async Task Backup_WhenARecordingIsDeletedAndAnotherReplaced_ShouldKeepOnlyTheNewAudio()
    {
        using var host = await Journey.StartAsync(configureServices: s => Journey.UseOpenRouter(s, Journey.OpenRouter()));
        var person = await Journey.FillAsync(host);
        await BackupsApi.SaveAsync(host, BackupsApi.Folder(host));
        await Journey.BackUpNowAsync(host);
        (await CopiesAsync(host)).ShouldBe([Hex(person.FirstAudio), Hex(person.SecondAudio)], ignoreOrder: true);
        byte[] replaced = [.. "replaced "u8, .. person.SecondAudio];
        using var browser = Journey.Browser(host.Factory, person.Cookie);
        (await browser.DeleteAsync($"/api/recordings/{person.FirstId}")).EnsureSuccessStatusCode();
        await Copying.Audio.RecordingUploads.PutAsync(browser, person.SecondId, new MemoryStream(replaced));
        host.Clock.Advance(TimeSpan.FromMinutes(1));

        await Journey.BackUpNowAsync(host);

        (await CopiesAsync(host)).ShouldBe([Hex(replaced)]);
    }

    [Test]
    public async Task Restore_WhenThePassphraseChangedInBetween_ShouldOpenEachAudioWithItsOwnPassphrase()
    {
        using var replacement = new ReplacementServer();
        Person person;
        Guid newId;
        byte[] newAudio = [.. "recorded after the change "u8, .. Guid.NewGuid().ToByteArray()];
        DateTimeOffset now;
        string databaseKey;
        using (var host = await Journey.StartAsync(configureServices: s => Journey.UseOpenRouter(s, Journey.OpenRouter())))
        {
            person = await Journey.FillAsync(host);
            await BackupsApi.SaveAsync(host, BackupsApi.Folder(host));
            await Journey.BackUpNowAsync(host);
            host.Clock.Advance(TimeSpan.FromMinutes(1));
            await BackupsApi.SaveAsync(host, BackupsApi.Folder(host, SECOND_PASSPHRASE));
            using var browser = Journey.Browser(host.Factory, person.Cookie);
            newId = await Copying.Audio.RecordingUploads.AddAsync(browser, newAudio);

            var run = await Journey.BackUpNowAsync(host);

            databaseKey = run.DatabaseObjectKey!;
            now = host.Clock.GetUtcNow();
            Journey.CopyFolder(host.DestinationFolder, replacement.Download);
        }

        await replacement.RestoreDatabaseAsync(databaseKey, SECOND_PASSPHRASE);
        await replacement.SwitchScheduleOffAsync();
        var onlyNew = Path.Combine(replacement.Unpacked, "only-new");
        (await replacement.RestoreAudioAsync(SECOND_PASSPHRASE, onlyNew)).Code.ShouldNotBe(0);
        Directory.GetFiles(onlyNew).Select(path => Path.GetFileName(path)).ShouldBe([newId.ToString("N")]);
        var withOld = await replacement.RestoreAudioAsync();
        withOld.Code.ShouldNotBe(0, withOld.Text);
        Directory.GetFiles(replacement.AudioFolder).Select(path => Path.GetFileName(path))
            .ShouldBe([person.FirstId.ToString("N"), person.SecondId.ToString("N")], ignoreOrder: true);
        await replacement.RestoreAudioAsync(SECOND_PASSPHRASE);
        replacement.Start(now);

        using var restored = Journey.Browser(replacement.Factory, person.Cookie);
        (await Journey.AudioAsync(restored, person.FirstId)).ShouldBe(person.FirstAudio);
        (await Journey.AudioAsync(restored, person.SecondId)).ShouldBe(person.SecondAudio);
        (await Journey.AudioAsync(restored, newId)).ShouldBe(newAudio);
    }

    private static string Hex(byte[] bytes) => Convert.ToHexString(bytes);

    // The audio in every object at the destination that isn't a database. A copy of a file starts with two lines that name
    // it: the format's mark and the file's key.
    private static async Task<List<string>> CopiesAsync(BackupsTestHost host)
    {
        var copies = new List<string>();
        foreach (var key in host.Keys().Where(key => !key.StartsWith("database/", StringComparison.Ordinal)))
        {
            var copy = await host.DecryptAsync(key);
            var secondLine = Array.IndexOf(copy, (byte)'\n', Array.IndexOf(copy, (byte)'\n') + 1);
            copies.Add(Hex(copy[(secondLine + 1)..]));
        }

        return copies;
    }

    private static void ShouldSayAudioIsInS3(JsonNode page)
    {
        page["audio"]!["inFolder"]!.GetValue<bool>().ShouldBeFalse();
        var audio = page["coverage"]!.AsArray().Single(row => row!["name"]!.GetValue<string>() == "Audio")!;
        audio["included"]!.GetValue<bool>().ShouldBeFalse();
        audio["text"]!.GetValue<string>().ShouldBe(IN_BUCKET);
    }

    private static async Task<List<string>> ObjectsAsync(S3BlobConnection bucket, string prefix)
    {
        using var client = S3TestBuckets.CreateClient(bucket);
        var listing = await client.ListObjectsV2Async(new ListObjectsV2Request { BucketName = bucket.Bucket, Prefix = prefix });
        return [.. (listing.S3Objects ?? []).Select(entry => entry.Key)];
    }

    // Step 2 of the guide for S3: everything under the prefix, keeping the folders.
    private static async Task DownloadAsync(S3BlobConnection bucket, string prefix, string to)
    {
        using var client = S3TestBuckets.CreateClient(bucket);
        foreach (var key in await ObjectsAsync(bucket, prefix))
        {
            var target = Path.Combine(to, key[prefix.Length..]);
            Directory.CreateDirectory(Path.GetDirectoryName(target)!);
            using var response = await client.GetObjectAsync(bucket.Bucket, key);
            await using var file = File.Create(target);
            await response.ResponseStream.CopyToAsync(file);
        }
    }

    private static async Task ExecuteAsync(string connectionString, string sql)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync();
    }
}
