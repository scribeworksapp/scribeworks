using System.Text.Json.Nodes;
using ShipLean.Backups;
using Microsoft.Extensions.DependencyInjection;

namespace ScribeWorks.WebApi.Tests.Backups.Admin;

using static BackupsApi;

[TestFixture]
public class BackupsSaveTests
{
    [Test]
    public async Task Save_WhenTheFirstOneHasNoPassphrase_ShouldRefusePassphrase()
    {
        using var host = await StartAsync();

        var response = await PutAsync(host, Folder(host, passphrase: null));

        (await RefusedFieldAsync(response)).ShouldBe("passphrase");
    }

    [Test]
    public async Task Save_WhenSecretAndPassphraseAreNull_ShouldKeepBoth()
    {
        using var host = await StartAsync();
        await SaveAsync(host, S3());

        var page = await SaveAsync(host, S3(secretKey: null, passphrase: null));

        page["settings"]!["passphraseGeneration"]!.GetValue<int>().ShouldBe(1);
        page["settings"]!["hasSecretKey"]!.GetValue<bool>().ShouldBeTrue();
        var config = await host.Services.GetRequiredService<IBackupConfigReader>().ReadAsync(CancellationToken.None);
        config!.Passphrase.ShouldBe(Support.BackupsTestHost.PASSPHRASE);
        config.Destination.S3!.SecretKey.ShouldBe(SECRET);
        config.IncludeFiles.ShouldBeTrue();
    }

    [Test]
    public async Task Save_WhenThePassphraseIsNew_ShouldAddOneToTheGeneration()
    {
        using var host = await StartAsync();
        await SaveAsync(host, Folder(host));

        var page = await SaveAsync(host, Folder(host, "another long passphrase"));

        page["settings"]!["passphraseGeneration"]!.GetValue<int>().ShouldBe(2);
    }

    [Test]
    public async Task Save_WhenTheServerAddressChanges_ShouldAskForTheSecretAgain()
    {
        using var host = await StartAsync();
        await SaveAsync(host, S3());
        var changed = S3(secretKey: null, passphrase: null);
        changed["endpointUrl"] = "http://127.0.0.1:9001";

        var response = await PutAsync(host, changed);

        (await RefusedFieldAsync(response)).ShouldBe("secretKey");
        (await RowAsync(host)).EndpointUrl.ShouldBe(ENDPOINT);
    }

    [Test]
    public async Task Save_WhenTheAccessKeyIsCleared_ShouldClearBothKeys()
    {
        using var host = await StartAsync();
        await SaveAsync(host, S3());
        var changed = S3(secretKey: null, passphrase: null);
        changed["accessKeyId"] = "";

        var page = await SaveAsync(host, changed);

        page["settings"]!["hasSecretKey"]!.GetValue<bool>().ShouldBeFalse();
        var row = await RowAsync(host);
        row.AccessKeyId.ShouldBeNull();
        row.SealedSecretKey.ShouldBeNull();
    }

    [Test]
    public async Task Save_WhenTheProviderChanges_ShouldClearTheOtherOnes()
    {
        using var host = await StartAsync();
        await SaveAsync(host, S3());

        await SaveAsync(host, Folder(host, passphrase: null));

        var folder = await RowAsync(host);
        (folder.Bucket, folder.Region, folder.EndpointUrl, folder.Prefix).ShouldBe((null, null, null, null));
        (folder.AccessKeyId, folder.SealedSecretKey, folder.ForcePathStyle).ShouldBe((null, null, false));
        await SaveAsync(host, S3(passphrase: null));
        (await RowAsync(host)).FolderPath.ShouldBeNull();
    }

    [Test]
    public async Task Save_WhenNothingChanged_ShouldStillSetUpdatedAt()
    {
        using var host = await StartAsync();
        await SaveAsync(host, Folder(host));
        var first = (await RowAsync(host)).UpdatedAt;
        host.Clock.Advance(TimeSpan.FromMinutes(5));

        var page = await SaveAsync(host, Folder(host, passphrase: null));

        (await RowAsync(host)).UpdatedAt.ShouldBe(first + TimeSpan.FromMinutes(5));
        page["settings"]!["savedLabel"]!.GetValue<string>().ShouldBe("Saved 1 Jan 2027, 09:05 UTC");
    }

    [Test]
    public async Task Save_WhenDone_ShouldNeitherAnswerNorStoreThePlainSecrets()
    {
        using var host = await StartAsync();
        var request = S3();
        request.ToJsonString().ShouldContain(SECRET);

        JsonNode[] replies = [await SaveAsync(host, request), await PageAsync(host)];
        var row = await RowAsync(host);

        string?[] seen = [.. replies.Select(r => r.ToJsonString()), row.SealedSecretKey, row.SealedPassphrase];
        seen.ShouldAllBe(text => !text!.Contains(SECRET) && !text.Contains(Support.BackupsTestHost.PASSPHRASE));
    }

    [TestCase("passphrase", "passphrase", "\"short\"")]
    [TestCase("cron", "cron", "\"*/10 * * * *\"")]
    [TestCase("cron", "cron", "null")]
    [TestCase("keepCount", "keepCount", "0")]
    [TestCase("keepCount", "keepCount", "366")]
    [TestCase("keepCount", "keepCount", "null")]
    [TestCase("provider", "provider", "null")]
    [TestCase("folderPath", "folderPath", "\"backups\"")]
    [TestCase("folderPath", "folderPath", "null")]
    public async Task Save_WhenAFieldIsWrong_ShouldNameIt(string field, string property, string json)
    {
        using var host = await StartAsync();
        var request = Folder(host);
        request[property] = JsonNode.Parse(json);

        var response = await PutAsync(host, request);

        (await RefusedFieldAsync(response)).ShouldBe(field);
    }

    [Test]
    public async Task Save_WhenTheBucketIsMissing_ShouldRefuseBucket()
    {
        using var host = await StartAsync();
        var request = S3();
        request["bucket"] = null;

        var response = await PutAsync(host, request);

        (await RefusedFieldAsync(response)).ShouldBe("bucket");
    }

    // The audio folder is "blobs" beside the host's destination folder.
    [TestCase("blobs")]
    [TestCase("blobs/backups")]
    [TestCase("")]
    public async Task Save_WhenTheFolderOverlapsTheAudio_ShouldRefuseFolderPath(string relative)
    {
        using var host = await StartAsync();
        var root = Path.GetDirectoryName(host.BlobFolder)!;
        var request = Folder(host);
        request["folderPath"] = Path.TrimEndingDirectorySeparator(Path.Combine(root, relative));

        var response = await PutAsync(host, request);

        (await RefusedFieldAsync(response)).ShouldBe("folderPath");
    }

    [Test]
    public async Task Save_WhenTheFolderOnlyStartsLikeTheAudio_ShouldAccept()
    {
        using var host = await StartAsync();
        var request = Folder(host);
        request["folderPath"] = host.BlobFolder + "-backups";

        var page = await SaveAsync(host, request);

        page["settings"]!["folderPath"]!.GetValue<string>().ShouldBe(host.BlobFolder + "-backups");
    }

    [TestCase("media/audio/", "")]
    [TestCase("media/audio/", "media/audio/")]
    [TestCase("media/audio", "media/audio/")]
    [TestCase("media/audio/", "media/")]
    [TestCase("media/audio/", "media/audio/voice-keys/")]
    [TestCase("media/audio/", "media/audio/models/x/")]
    [TestCase("media-", "media-models/")]
    [TestCase("", "voice-keys/")]
    public async Task Save_WhenThePrefixOverlapsTheAudio_ShouldRefusePrefix(string audioPrefix, string prefix)
    {
        using var host = await StartWithAudioInS3Async(audioPrefix);
        var request = S3();
        request["bucket"] = AUDIO_BUCKET;
        request["prefix"] = prefix;

        var saved = await PutAsync(host, request);
        var tested = await System.Net.Http.Json.HttpClientJsonExtensions.PostAsJsonAsync(host.Client, $"{API}/test", request);

        (await RefusedFieldAsync(saved)).ShouldBe("prefix");
        (await RefusedFieldAsync(tested)).ShouldBe("prefix");
    }

    [Test]
    public async Task Save_WhenTheSameBucketHasAFolderOfItsOwn_ShouldAcceptWithANotice()
    {
        using var host = await StartWithAudioInS3Async();
        var request = S3();
        request["bucket"] = AUDIO_BUCKET;

        var page = await SaveAsync(host, request);

        page["status"]!["notice"]!.GetValue<string>()
            .ShouldBe("Backups go to the same bucket as your audio. Losing that bucket loses both.");
    }

    [Test]
    public async Task Save_WhenTheBucketIsOnAnotherServer_ShouldHaveNoNotice()
    {
        using var host = await StartWithAudioInS3Async();
        var request = S3();
        request["bucket"] = AUDIO_BUCKET;
        request["endpointUrl"] = "http://127.0.0.1:9001";
        request["prefix"] = "";

        var page = await SaveAsync(host, request);

        page["status"]!["notice"].ShouldBeNull();
    }
}
