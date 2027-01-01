using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Tests.Backups.Support;
using ShipLean.Backups;
using ShipLean.Backups.Testing.Copying;

namespace ScribeWorks.WebApi.Tests.Backups.Copying.Audio;

// The package's contract, over a real app and its audio folder: audio is uploaded, replaced and deleted through the API.
// A key is a recording's id, so NewKey names a recording without audio and AddAsync uploads it.
[TestFixture]
public class RecordingAudioSourceTests : BackupFileSourceContract
{
    // NewKey can't wait for the API, so the recordings a test can ask for are made before it starts.
    private const int KEYS_PER_TEST = 3;

    private readonly Queue<string> _keys = new();
    private BackupsTestHost _host = null!;

    [SetUp]
    public async Task StartApp()
    {
        _host = await BackupsTestHost.StartAsync();
        await BackupAudioSwitch.SetAsync(_host.Services, includeAudio: true);
        _keys.Clear();
        for (var i = 0; i < KEYS_PER_TEST; i++)
        {
            _keys.Enqueue((await RecordingUploads.CreateAsync(_host.Client)).ToString("N"));
        }
    }

    [TearDown]
    public void StopApp() => _host.Dispose();

    protected override IBackupFileSource Source => _host.Services.GetRequiredService<IBackupFileSource>();

    protected override bool ReusesDeletedKeys => false;

    protected override string ContentType => "audio/mp4";

    protected override string OtherContentType => "audio/ogg";

    protected override string? LongerKey(string key) => null;

    protected override string NewKey() => _keys.Dequeue();

    protected override Task AddAsync(string key, Stream content, string contentType) =>
        RecordingUploads.PutAsync(_host.Client, Guid.ParseExact(key, "N"), content, contentType);

    protected override Task ReplaceAsync(string key, Stream content, string contentType) => AddAsync(key, content, contentType);

    protected override async Task DeleteAsync(string key) =>
        (await _host.Client.DeleteAsync($"/api/recordings/{Guid.ParseExact(key, "N")}")).EnsureSuccessStatusCode();
}
