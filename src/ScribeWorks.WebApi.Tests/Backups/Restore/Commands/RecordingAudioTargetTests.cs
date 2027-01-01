using Microsoft.Extensions.Configuration;
using ScribeWorks.WebApi.Features.Backups.Restore;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ShipLean.Backups;
using ShipLean.Backups.Testing.Copying;

namespace ScribeWorks.WebApi.Tests.Backups.Restore.Commands;

[TestFixture]
public class RecordingAudioTargetTests : BackupFileTargetContract
{
    private string _root = null!;

    private string AudioFolder => Path.Combine(_root, "blobs");

    [SetUp]
    public void MakeFolder() => _root = Directory.CreateTempSubdirectory("scribe-works-restore-").FullName;

    [TearDown]
    public void DeleteFolder() => Directory.Delete(_root, recursive: true);

    protected override IBackupFileTarget Create() => new RecordingAudioTarget(Configuration());

    // A folder keeps no content type: the app takes it from the recording's row, so both are the same here.
    protected override string ContentType => "audio/mp4";

    protected override string OtherContentType => ContentType;

    protected override string NewKey() => Guid.NewGuid().ToString("N");

    protected override async Task<BackupFileContent?> ReadAsync(IBackupFileTarget target, string key)
    {
        var content = await new FileBlobStore(Configuration()).OpenReadAsync(key, CancellationToken.None);
        return content == null ? null : new BackupFileContent(content.Content, ContentType);
    }

    [Test]
    public void Create_WhenAudioIsInS3_ShouldRefuse()
    {
        var configuration = Configuration(new() { [BlobStoreSetup.S3_CONNECTION_SETTING] = "bucket=audio" });

        var refusal = Should.Throw<InvalidOperationException>(() => new RecordingAudioTarget(configuration));

        refusal.Message.ShouldContain("This server's audio is in S3");
        refusal.Message.ShouldNotContain("bucket=audio");
    }

    [TestCase("../outside")]
    [TestCase("inside/../../outside")]
    [TestCase("/outside")]
    public async Task Put_WhenTheKeyLeavesTheAudioFolder_ShouldRefuseAndWriteNothing(string key)
    {
        var target = Create();

        await Should.ThrowAsync<ArgumentException>(() => target.PutAsync(key, new MemoryStream([1]), ContentType, CancellationToken.None));
        await Should.ThrowAsync<ArgumentException>(() => target.ExistsAsync(key, CancellationToken.None));

        Directory.EnumerateFiles(_root, "*", SearchOption.AllDirectories).ShouldBeEmpty();
        File.Exists(Path.GetFullPath(Path.Combine(AudioFolder, key))).ShouldBeFalse();
    }

    private IConfiguration Configuration(Dictionary<string, string?>? more = null) => new ConfigurationBuilder()
        .AddInMemoryCollection(new Dictionary<string, string?>(more ?? []) { [FileBlobStore.BLOB_PATH_SETTING] = AudioFolder })
        .Build();
}
