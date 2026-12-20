using System.Security.Cryptography;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Data;

// Unit tests for the pure parts and the key ring, over in-memory configuration and temporary folders.
[TestFixture]
public class VoicePrintsTests
{
    private const string UNREACHABLE_BUCKET = "bucket=unused;serviceUrl=http://127.0.0.1:1;accessKey=a;secretKey=b;forcePathStyle=true";

    private readonly List<string> _folders = [];

    [TearDown]
    public void DeleteFolders()
    {
        foreach (var folder in _folders.Where(Directory.Exists))
        {
            Directory.Delete(folder, recursive: true);
        }

        _folders.Clear();
    }

    [Test]
    public void Protect_ThenUnprotect_ShouldReturnTheSamePrint()
    {
        var prints = Build(KeysAt(NewFolder()));
        var print = SamplePrint();

        prints.Unprotect(prints.Protect(print)).ShouldBe(print);
    }

    [Test]
    public void Protect_ShouldNotContainThePrintsBytes()
    {
        var prints = Build(KeysAt(NewFolder()));
        var print = SamplePrint();
        var raw = new byte[print.Length * sizeof(float)];
        Buffer.BlockCopy(print, 0, raw, 0, raw.Length);

        var stored = prints.Protect(print);

        stored.AsSpan().IndexOf(raw.AsSpan(0, 16)).ShouldBe(-1);
        stored.Length.ShouldBeGreaterThan(raw.Length);
    }

    [Test]
    public void Unprotect_OfTamperedBytes_ShouldThrow()
    {
        var prints = Build(KeysAt(NewFolder()));
        var stored = prints.Protect(SamplePrint());
        stored[^1] ^= 0xFF;

        Should.Throw<CryptographicException>(() => prints.Unprotect(stored));
    }

    [Test]
    public void Unprotect_WithAnotherKeyRing_ShouldThrow()
    {
        var stored = Build(KeysAt(NewFolder())).Protect(SamplePrint());

        Should.Throw<CryptographicException>(() => Build(KeysAt(NewFolder())).Unprotect(stored));
    }

    [Test]
    public void TryUnprotect_WithAnotherKeyRing_ShouldBeNull()
    {
        var stored = Build(KeysAt(NewFolder())).Protect(SamplePrint());

        Build(KeysAt(NewFolder())).TryUnprotect(stored).ShouldBeNull();
    }

    [Test]
    public void TryUnprotect_WhenStoreNotReady_ShouldBeNull()
    {
        var stored = Build(KeysAt(NewFolder())).Protect(SamplePrint());
        var notReady = Build(PostgresWithoutSetting());

        notReady.TryUnprotect(stored).ShouldBeNull();
    }

    [Test]
    public void KeyStore_TwoInstancesOnOneFolder_ShouldReadEachOthersPrints()
    {
        var folder = NewFolder();
        var first = Build(KeysAt(folder));
        var second = Build(KeysAt(folder));
        var print = SamplePrint();

        second.TryUnprotect(first.Protect(print)).ShouldBe(print);
        first.TryUnprotect(second.Protect(print)).ShouldBe(print);
    }

    [Test]
    public void Cosine_OfNormalisedPrints_ShouldBeTheDotProduct()
    {
        VoicePrints.Cosine([1f, 0f], [0.6f, 0.8f]).ShouldBe(0.6, 1e-6);
        VoicePrints.Cosine([0.6f, 0.8f], [0.6f, 0.8f]).ShouldBe(1.0, 1e-6);
    }

    [Test]
    public void MeanNormalised_ShouldHaveLengthOne()
    {
        var mean = VoicePrints.MeanNormalised([[1f, 0f, 0f], [0f, 1f, 0f]]);

        VoicePrints.Cosine(mean, mean).ShouldBe(1.0, 1e-6);
        mean[0].ShouldBe(mean[1], 1e-6f);
        mean[2].ShouldBe(0f);
    }

    [Test]
    public void KeyStore_OnSqliteWithoutTheSetting_ShouldWriteUnderKeysFolderVoicePrints()
    {
        var dbPath = Path.Combine(NewFolder(), "scribe-works.db");
        var prints = Build(new Dictionary<string, string?> { [DataProtectionSetup.DB_PATH_SETTING] = dbPath });

        prints.IsKeyStoreReady.ShouldBeTrue();
        prints.Protect(SamplePrint());

        var folder = Path.Combine(DataProtectionSetup.KeysFolderOf(dbPath), "voice-prints");
        Directory.GetFiles(folder, "key-*.xml").ShouldNotBeEmpty();
    }

    [Test]
    public void KeyStore_WithTheSetting_ShouldWriteThere()
    {
        var folder = Path.Combine(NewFolder(), "mounted");
        var prints = Build(KeysAt(folder));

        prints.Protect(SamplePrint());

        Directory.GetFiles(folder, "key-*.xml").ShouldNotBeEmpty();
    }

    [Test]
    public void KeyStore_OnPostgresWithoutTheSetting_ShouldNotBeReadyAndProtectShouldThrow()
    {
        var prints = Build(PostgresWithoutSetting());

        prints.IsKeyStoreReady.ShouldBeFalse();
        Should.Throw<InvalidOperationException>(() => prints.Protect(SamplePrint()));
        Should.Throw<InvalidOperationException>(() => prints.Unprotect([1, 2, 3]));
    }

    [Test]
    public void KeyStore_WhenTheFolderCannotBeCreated_ShouldNotBeReady()
    {
        var file = Path.Combine(NewFolder(), "not-a-folder");
        File.WriteAllText(file, "x");
        var prints = Build(KeysAt(Path.Combine(file, "keys")));

        prints.IsKeyStoreReady.ShouldBeFalse();
        Should.Throw<InvalidOperationException>(() => prints.Protect(SamplePrint()));
    }

    // The bucket in these two can't be reached, so a ring that tried it would not be ready.
    [Test]
    public void KeyStore_WithTheSettingAndABucket_ShouldUseTheFolder()
    {
        var folder = NewFolder();
        var prints = Build(new(PostgresWithoutSetting()) { [VoicePrints.KEYS_DIR_SETTING] = folder, [BlobStoreSetup.S3_CONNECTION_SETTING] = UNREACHABLE_BUCKET });

        prints.Protect(SamplePrint());

        prints.UsesBucket.ShouldBeFalse();
        Directory.GetFiles(folder, "key-*.xml").ShouldNotBeEmpty();
    }

    [Test]
    public void KeyStore_OnSqliteWithABucket_ShouldStayInTheKeysFolder()
    {
        var dbPath = Path.Combine(NewFolder(), "scribe-works.db");
        var prints = Build(new() { [DataProtectionSetup.DB_PATH_SETTING] = dbPath, [BlobStoreSetup.S3_CONNECTION_SETTING] = UNREACHABLE_BUCKET });

        prints.Protect(SamplePrint());

        prints.UsesBucket.ShouldBeFalse();
        Directory.GetFiles(Path.Combine(DataProtectionSetup.KeysFolderOf(dbPath), "voice-prints"), "key-*.xml").ShouldNotBeEmpty();
    }

    private static float[] SamplePrint() => Enumerable.Range(1, 192).Select(i => (float)Math.Sin(i) / 10f).ToArray();

    private static Dictionary<string, string?> KeysAt(string folder) => new() { [VoicePrints.KEYS_DIR_SETTING] = folder };

    private static Dictionary<string, string?> PostgresWithoutSetting() => new() { ["SCRIBEWORKS_DB_CONNECTION"] = "Host=localhost;Database=unused" };

    private string NewFolder()
    {
        var folder = Directory.CreateTempSubdirectory("scribe-works-voice-keys-").FullName;
        _folders.Add(folder);
        return folder;
    }

    private static VoicePrints Build(Dictionary<string, string?> settings)
        => new(new ConfigurationBuilder().AddInMemoryCollection(settings).Build(), NullLogger<VoicePrints>.Instance);
}
