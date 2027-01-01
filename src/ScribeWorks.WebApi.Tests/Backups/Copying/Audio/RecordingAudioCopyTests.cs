using System.Text;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Tests.Backups.Support;
using ScribeWorks.WebApi.Tests.Recordings.Blobs;
using ScribeWorks.WebApi.Tests.Support;
using ShipLean.Backups;

namespace ScribeWorks.WebApi.Tests.Backups.Copying.Audio;

// Runs with the real audio source: what the destination holds after them.
[TestFixture]
public class RecordingAudioCopyTests
{
    private const string NEW_PASSPHRASE = "battery staple correct horse";

    private static readonly byte[] FIRST = Encoding.ASCII.GetBytes("the first take of the audio");
    private static readonly byte[] SECOND = Encoding.ASCII.GetBytes("a second take that replaced it");

    [Test]
    public async Task Copy_WhenAudioIsReplaced_ShouldHoldOnlyTheNewAudio()
    {
        using var host = await StartAsync();
        var id = await RecordingUploads.AddAsync(host.Client, FIRST);
        await RunAsync(host);
        var before = CopyOf(host, id);
        Holds(await host.DecryptAsync(before), FIRST).ShouldBeTrue();

        await RecordingUploads.PutAsync(host.Client, id, new MemoryStream(SECOND));
        await RunAsync(host);

        var after = CopyOf(host, id);
        after.ShouldNotBe(before);
        var bytes = await host.DecryptAsync(after);
        Holds(bytes, SECOND).ShouldBeTrue();
        Holds(bytes, FIRST).ShouldBeFalse();
    }

    [Test]
    public async Task Copy_WhenARecordingIsDeleted_ShouldRemoveItsAudio()
    {
        using var host = await StartAsync();
        var kept = await RecordingUploads.AddAsync(host.Client, FIRST);
        var deleted = await RecordingUploads.AddAsync(host.Client, SECOND);
        await RunAsync(host);
        CopiesOf(host, deleted).Count.ShouldBe(1);

        await DeleteAsync(host, deleted);
        await RunAsync(host);

        CopiesOf(host, deleted).ShouldBeEmpty();
        CopiesOf(host, kept).Count.ShouldBe(1);
    }

    [Test]
    public async Task Copy_WhenAudioIsSwitchedOffAndARecordingIsDeleted_ShouldStillRemoveItsAudio()
    {
        using var host = await StartAsync();
        var kept = await RecordingUploads.AddAsync(host.Client, FIRST);
        var deleted = await RecordingUploads.AddAsync(host.Client, SECOND);
        await RunAsync(host);
        CopiesOf(host, deleted).Count.ShouldBe(1);

        await BackupAudioSwitch.SetAsync(host.Services, includeAudio: false);
        await DeleteAsync(host, deleted);
        var added = await RecordingUploads.AddAsync(host.Client, FIRST);
        await RunAsync(host);

        CopiesOf(host, deleted).ShouldBeEmpty();
        CopiesOf(host, kept).Count.ShouldBe(1);
        CopiesOf(host, added).ShouldBeEmpty();
    }

    [Test]
    [RequiresTestS3]
    public async Task Copy_WhenAudioIsInS3_ShouldCopyNone()
    {
        var bucket = await S3TestBuckets.NewBucketAsync();
        try
        {
            using var host = await StartAsync(new() { [BlobStoreSetup.S3_CONNECTION_SETTING] = S3TestBuckets.ToAppSetting(bucket) });
            var id = await RecordingUploads.AddAsync(host.Client, FIRST);
            (await host.Client.GetByteArrayAsync($"/api/recordings/{id}/audio")).ShouldBe(FIRST);

            var run = await RunAsync(host);

            run.FilesCopied.ShouldBe(0);
            run.FilesMissing.ShouldBe(0);
            host.Keys().ShouldHaveSingleItem().ShouldBe(run.DatabaseObjectKey);
        }
        finally
        {
            await S3TestBuckets.DeleteBucketAsync(bucket);
        }
    }

    [Test]
    public async Task Copy_WhenAFileIsGone_ShouldCountItAndKeepTheOldCopy()
    {
        using var host = await StartAsync();
        var id = await RecordingUploads.AddAsync(host.Client, FIRST);
        await RunAsync(host);
        var before = CopyOf(host, id);

        File.Delete(BlobOf(host, id));
        var run = await RunAsync(host);

        run.FilesMissing.ShouldBe(1);
        CopyOf(host, id).ShouldBe(before);
    }

    [Test]
    public async Task Copy_WhenAFileCannotBeOpened_ShouldFailTheRun()
    {
        using var host = await StartAsync();
        var id = await RecordingUploads.AddAsync(host.Client, FIRST);
        File.Delete(BlobOf(host, id));
        Directory.CreateDirectory(BlobOf(host, id));

        var run = await host.RunAsync();

        run.State.ShouldBe(BackupRunState.Failed);
        run.Error.ShouldNotBeNull().ShouldContain(id.ToString("N"));
    }

    [Test]
    public async Task Copy_WhenThePassphraseChanges_ShouldNotCopyOldAudioAgain()
    {
        using var host = await StartAsync();
        var old = await RecordingUploads.AddAsync(host.Client, FIRST);
        await RunAsync(host);
        var before = CopyOf(host, old);

        host.FakeConfig.Config = host.FolderConfig() with { Passphrase = NEW_PASSPHRASE, PassphraseGeneration = 2 };
        var added = await RecordingUploads.AddAsync(host.Client, SECOND);
        var run = await RunAsync(host);

        run.FilesCopied.ShouldBe(1);
        CopyOf(host, old).ShouldBe(before);
        Holds(await host.DecryptAsync(CopyOf(host, added), NEW_PASSPHRASE), SECOND).ShouldBeTrue();
    }

    private static async Task<BackupsTestHost> StartAsync(Dictionary<string, string?>? extraConfig = null)
    {
        var host = await BackupsTestHost.StartAsync(extraConfig: extraConfig);
        await BackupAudioSwitch.SetAsync(host.Services, includeAudio: true);
        return host;
    }

    // A run that has to succeed, each at a time of its own.
    private static async Task<BackupRun> RunAsync(BackupsTestHost host)
    {
        host.Clock.Advance(TimeSpan.FromMinutes(1));
        var run = await host.RunAsync();
        run.State.ShouldBe(BackupRunState.Succeeded, run.Error);
        return run;
    }

    private static async Task DeleteAsync(BackupsTestHost host, Guid id) =>
        (await host.Client.DeleteAsync($"/api/recordings/{id}")).EnsureSuccessStatusCode();

    private static string BlobOf(BackupsTestHost host, Guid id) => Path.Combine(host.BlobFolder, id.ToString("N"));

    private static List<string> CopiesOf(BackupsTestHost host, Guid id) =>
        host.Keys().Where(key => key.Contains(id.ToString("N"), StringComparison.Ordinal)).ToList();

    private static string CopyOf(BackupsTestHost host, Guid id) => CopiesOf(host, id).ShouldHaveSingleItem();

    private static bool Holds(byte[] bytes, byte[] part) => bytes.AsSpan().IndexOf(part) >= 0;
}
