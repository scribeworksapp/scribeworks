using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Backups.Copying;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Tests.Backups.Support;
using ScribeWorks.WebApi.Tests.Support;
using ShipLean.Backups;

namespace ScribeWorks.WebApi.Tests.Backups.Copying.Database;

[TestFixture]
public class SignInKeysFolderTests
{
    private const string TEMP_SETTING = "SCRIBEWORKS_BACKUP_TEMP";

    private string _temp = "";

    [SetUp]
    public void CreateTemp() => _temp = Directory.CreateTempSubdirectory("scribe-works-keys-test-").FullName;

    [TearDown]
    public void DeleteTemp() => Directory.Delete(_temp, recursive: true);

    [Test]
    [SqliteOnly("Sign-in keys are on disk with SQLite only.")]
    public async Task Folder_WhenVoicePrintKeysAreBesideTheSignInKeys_ShouldHoldOnlySignInKeys()
    {
        using var host = await StartAsync();
        var keys = DataProtectionSetup.KeysFolderOf(host.DbPath);
        host.Services.GetRequiredService<IDataProtectionProvider>().CreateProtector("test").Protect("value");
        host.Services.GetRequiredService<VoicePrints>().Protect([1f]);
        await File.WriteAllTextAsync(Path.Combine(keys, "half-written.tmp"), "half");
        var signInKeys = Names(Directory.GetFiles(keys, "*.xml"));
        var voiceKeys = Names(Directory.GetFiles(Path.Combine(keys, "voice-prints"), "*.xml"));
        signInKeys.ShouldNotBeEmpty();
        voiceKeys.ShouldNotBeEmpty();

        var run = await host.RunAsync();

        var entries = await host.ReadArchiveAsync(run.DatabaseObjectKey!);
        ArchivedKeys(entries.Keys).ShouldBe(signInKeys);
        foreach (var name in signInKeys)
        {
            entries[$"keys/{name}"].ShouldBe(await File.ReadAllBytesAsync(Path.Combine(keys, name)));
        }

        // Links, in a folder only its owner can open, which goes when the host stops and leaves the keys.
        var staging = host.Services.GetRequiredService<SignInKeysFolder>().Folder!.Path;
        Path.GetDirectoryName(staging).ShouldBe(_temp);
        Directory.GetFiles(staging).ShouldAllBe(link => new FileInfo(link).LinkTarget == Path.Combine(keys, Path.GetFileName(link)));
        if (!OperatingSystem.IsWindows())
        {
            File.GetUnixFileMode(staging).ShouldBe(UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        }

        await host.Factory.DisposeAsync();
        Directory.Exists(staging).ShouldBeFalse();
        Names(Directory.GetFiles(keys, "*.xml")).ShouldBe(signInKeys);
    }

    [Test]
    [SqliteOnly("Sign-in keys are on disk with SQLite only.")]
    public async Task Folder_WhenAKeyIsAddedLater_ShouldHoldItOnTheNextCopy()
    {
        using var host = await StartAsync();
        var keys = DataProtectionSetup.KeysFolderOf(host.DbPath);
        host.Services.GetRequiredService<IDataProtectionProvider>().CreateProtector("test").Protect("value");
        var first = await host.RunAsync();
        ArchivedKeys((await host.ReadArchiveAsync(first.DatabaseObjectKey!)).Keys).ShouldNotContain("key-later.xml");
        await File.WriteAllTextAsync(Path.Combine(keys, "key-later.xml"), "<key />");
        host.Clock.Advance(TimeSpan.FromMinutes(1));

        var second = await host.RunAsync();

        var archived = ArchivedKeys((await host.ReadArchiveAsync(second.DatabaseObjectKey!)).Keys);
        archived.ShouldContain("key-later.xml");
        archived.ShouldBe(Names(Directory.GetFiles(keys, "*.xml")));
    }

    [TestCase(false)]
    [TestCase(true)]
    [SqliteOnly("Sign-in keys are on disk with SQLite only.")]
    public async Task Folder_WhenVoiceKeysDirIsTheSignInKeysFolder_ShouldFailTheRunAndStoreNothing(bool throughALink)
    {
        using var host = await StartAsync();
        var keys = DataProtectionSetup.KeysFolderOf(host.DbPath);
        host.Services.GetRequiredService<IDataProtectionProvider>().CreateProtector("test").Protect("value");
        var voiceKeys = throughALink ? Directory.CreateSymbolicLink(Path.Combine(_temp, "voice-link"), keys).FullName : keys;
        host.Services.GetRequiredService<IConfiguration>()[VoicePrints.KEYS_DIR_SETTING] = voiceKeys;
        host.Services.GetRequiredService<VoicePrints>().Protect([1f]);

        var run = await host.RunAsync();

        run.State.ShouldBe(BackupRunState.Failed);
        run.Error!.ShouldContain(VoicePrints.KEYS_DIR_SETTING);
        host.Keys().ShouldBeEmpty();
    }

    [TestCase(false)]
    [TestCase(true)]
    [SqliteOnly("Sign-in keys are on disk with SQLite only.")]
    public async Task Folder_WhenASignInKeyWasCopiedIntoTheDefaultVoiceFolder_ShouldFailTheRunAndStoreNothing(bool voiceKeysElsewhere)
    {
        using var host = await StartAsync();
        var keys = DataProtectionSetup.KeysFolderOf(host.DbPath);
        host.Services.GetRequiredService<IDataProtectionProvider>().CreateProtector("test").Protect("value");
        if (voiceKeysElsewhere)
        {
            host.Services.GetRequiredService<IConfiguration>()[VoicePrints.KEYS_DIR_SETTING] = Path.Combine(_temp, "own-voice-keys");
        }

        var signInKey = Directory.GetFiles(keys, "*.xml")[0];
        var voiceFolder = Directory.CreateDirectory(Path.Combine(keys, "voice-prints")).FullName;
        File.Copy(signInKey, Path.Combine(voiceFolder, Path.GetFileName(signInKey)));

        var run = await host.RunAsync();

        run.State.ShouldBe(BackupRunState.Failed);
        run.Error!.ShouldContain(Path.GetFileName(signInKey));
        run.Error!.ShouldContain(voiceFolder);
        run.Error!.ShouldContain("Stop the server, delete that copy and start the server again.");
        run.Error!.ShouldContain("Then people whose voice profile no longer works need to make it again.");
        host.Keys().ShouldBeEmpty();
    }

    [Test]
    [SqliteOnly("Sign-in keys are on disk with SQLite only.")]
    public async Task Folder_WhenVoiceKeysHaveAFolderOfTheirOwn_ShouldSucceedWithoutTheVoiceKey()
    {
        using var host = await StartAsync();
        var keys = DataProtectionSetup.KeysFolderOf(host.DbPath);
        host.Services.GetRequiredService<IDataProtectionProvider>().CreateProtector("test").Protect("value");
        var voiceFolder = Path.Combine(_temp, "own-voice-keys");
        host.Services.GetRequiredService<IConfiguration>()[VoicePrints.KEYS_DIR_SETTING] = voiceFolder;
        host.Services.GetRequiredService<VoicePrints>().Protect([1f]);
        var voiceKeys = Names(Directory.GetFiles(voiceFolder, "*.xml"));
        voiceKeys.ShouldNotBeEmpty();

        var run = await host.RunAsync();

        run.State.ShouldBe(BackupRunState.Succeeded, run.Error);
        var archived = ArchivedKeys((await host.ReadArchiveAsync(run.DatabaseObjectKey!)).Keys);
        archived.ShouldBe(Names(Directory.GetFiles(keys, "*.xml")));
        archived.Intersect(voiceKeys).ShouldBeEmpty();
    }

    [Test]
    [SqliteOnly("Sign-in keys are on disk with SQLite only.")]
    public async Task Folder_WhenTheTempFolderIsMissing_ShouldNotMakeItAndFail()
    {
        var missing = Path.Combine(_temp, "unmounted");
        using var host = await BackupsTestHost.StartAsync(
            BackupParts.Database, new Dictionary<string, string?> { [TEMP_SETTING] = missing });
        var database = host.Services.GetRequiredService<IBackupDatabase>();

        var run = await host.RunAsync();
        var failure = await Should.ThrowAsync<DatabaseCopyException>(() => database.CopyAsync(Stream.Null, CancellationToken.None));

        run.State.ShouldBe(BackupRunState.Failed);
        // The package makes its own temporary file before it asks for the database, so the run fails with its words.
        run.Error!.ShouldStartWith("The temporary file could not be created");
        run.Error.ShouldContain(missing);
        host.Keys().ShouldBeEmpty();
        failure.Message.ShouldContain(TEMP_SETTING);
        Directory.Exists(missing).ShouldBeFalse();
    }

    [Test]
    public void Folder_WhenPostgres_ShouldBeNull()
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = "Host=db" })
            .Build();
        using var keys = new SignInKeysFolder(configuration);

        keys.Refresh();

        keys.Folder.ShouldBeNull();
    }

    private Task<BackupsTestHost> StartAsync() =>
        BackupsTestHost.StartAsync(BackupParts.Database, new Dictionary<string, string?> { [TEMP_SETTING] = _temp });

    private static IReadOnlyList<string> Names(IEnumerable<string> paths) =>
        [.. paths.Select(path => Path.GetFileName(path)).Order(StringComparer.Ordinal)];

    // Everything in the archive besides the database, so that nothing else can slip in unseen. The reader names a folder's
    // file "<folder>/<path>".
    private static IReadOnlyList<string> ArchivedKeys(IEnumerable<string> entries)
    {
        var files = entries.Where(name => name != "database.sqlite").ToList();
        files.ShouldAllBe(name => name.StartsWith("keys/", StringComparison.Ordinal) && name.Count(c => c == '/') == 1);
        return Names(files);
    }
}
