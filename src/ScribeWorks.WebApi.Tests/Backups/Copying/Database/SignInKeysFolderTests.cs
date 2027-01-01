using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Backups.Copying;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Tests.Backups.Support;
using ScribeWorks.WebApi.Tests.Support;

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
