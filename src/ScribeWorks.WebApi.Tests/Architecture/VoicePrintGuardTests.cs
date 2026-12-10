using System.Reflection;
using Microsoft.AspNetCore.DataProtection;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

namespace ScribeWorks.WebApi.Tests.Architecture;

// Guard rails for voice prints (V4): where they may be mentioned, what may carry one, and what may reach the blob store or the
// app's key ring. Each detector is a small function, and each is also shown to catch a bad case made in this file.
[TestFixture]
public class VoicePrintGuardTests
{
    private static readonly string[] BANNED_FOLDERS =
    [
        "Features/Agents", "Features/Webhooks", "Features/Ai", "Features/Events", "Features/Summaries", "Features/Cleanup", "Infrastructure/Mcp",
    ];

    private const string VOICE_NAMESPACE = "ScribeWorks.WebApi.Features.VoiceProfiles";

    [Test]
    public void BannedFolders_ShouldNeverMentionFeaturesVoiceProfiles()
    {
        var root = WebApiSourceRoot();

        FilesMentioning(root, BANNED_FOLDERS, "Features.VoiceProfiles").ShouldBeEmpty();
    }

    [Test]
    public void BannedFolders_WhenAFileMentionsIt_ShouldBeCaught()
    {
        using var temp = new TempSource("Features/Ai/Bad.cs", "using ScribeWorks.WebApi.Features.VoiceProfiles;");

        FilesMentioning(temp.Root, BANNED_FOLDERS, "Features.VoiceProfiles").ShouldBe([Path.Combine("Features", "Ai", "Bad.cs")]);
    }

    [Test]
    public void ContractTypes_ShouldHaveNoFloatArrayOrPrint_ExceptPhoneVoiceProfile()
    {
        var contracts = typeof(VoiceProfilePage).Assembly.GetTypes().Where(t => t.Namespace?.EndsWith(".Contracts", StringComparison.Ordinal) == true);

        ContractOffenders(contracts).ShouldBeEmpty();
        typeof(PhoneVoiceProfile).GetProperty(nameof(PhoneVoiceProfile.Print)).ShouldNotBeNull("the one allowed carrier has gone, so the check proves nothing");
    }

    [Test]
    public void ContractTypes_WhenOneHasAFloatArrayOrAPrint_ShouldBeCaught()
    {
        ContractOffenders([typeof(BadFloats), typeof(BadPrint), typeof(PhoneVoiceProfile)]).ShouldBe([nameof(BadFloats), nameof(BadPrint)]);
    }

    [Test]
    public void VoiceProfileTypes_ShouldNotTakeIBlobStoreOrIDataProtectionProvider()
    {
        var voiceTypes = typeof(VoiceProfilePage).Assembly.GetTypes().Where(t => t.Namespace?.StartsWith(VOICE_NAMESPACE, StringComparison.Ordinal) == true);

        ForbiddenConstructorParameters(voiceTypes).ShouldBeEmpty();
    }

    [Test]
    public void VoiceProfileTypes_WhenOneTakesABlobStoreOrKeyRing_ShouldBeCaught()
    {
        ForbiddenConstructorParameters([typeof(TakesBlobs), typeof(TakesKeys), typeof(TakesNeither)]).ShouldBe([nameof(TakesBlobs), nameof(TakesKeys)]);
    }

    [Test]
    public void VoiceProfileSources_ShouldNotMentionDataProtectionKeys()
    {
        var root = WebApiSourceRoot();

        FilesMentioning(root, ["Features/VoiceProfiles"], "DataProtectionKeys").ShouldBeEmpty();
    }

    [Test]
    public void VoiceProfileSources_WhenAFileMentionsTheKeysTable_ShouldBeCaught()
    {
        using var temp = new TempSource("Features/VoiceProfiles/Bad.cs", "// reads the DataProtectionKeys table");

        FilesMentioning(temp.Root, ["Features/VoiceProfiles"], "DataProtectionKeys").ShouldBe([Path.Combine("Features", "VoiceProfiles", "Bad.cs")]);
    }

    // Source files under the folders (relative to root) that contain the text, as paths relative to root. Skips obj and Migrations.
    private static List<string> FilesMentioning(string root, string[] folders, string text)
        => [.. folders
            .Select(f => Path.Combine(root, f))
            .Where(Directory.Exists)
            .SelectMany(f => Directory.EnumerateFiles(f, "*.cs", SearchOption.AllDirectories))
            .Where(f => !f.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}") && !f.Contains($"{Path.DirectorySeparatorChar}Migrations{Path.DirectorySeparatorChar}"))
            .Where(f => File.ReadAllText(f).Contains(text, StringComparison.Ordinal))
            .Select(f => Path.GetRelativePath(root, f))
            .Order(StringComparer.Ordinal)];

    // Names of types, other than PhoneVoiceProfile, with a float[] property or a property called Print.
    private static List<string> ContractOffenders(IEnumerable<Type> types)
        => [.. types
            .Where(t => t != typeof(PhoneVoiceProfile))
            .Where(t => t.GetProperties().Any(p => p.PropertyType == typeof(float[]) || p.Name == "Print"))
            .Select(t => t.Name)
            .Order(StringComparer.Ordinal)];

    // Names of types with a constructor parameter that is the blob store or the app's data-protection provider.
    private static List<string> ForbiddenConstructorParameters(IEnumerable<Type> types)
        => [.. types
            .Where(t => t.GetConstructors(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance)
                .Any(c => c.GetParameters().Any(p => p.ParameterType == typeof(IBlobStore) || p.ParameterType == typeof(IDataProtectionProvider))))
            .Select(t => t.Name)
            .Order(StringComparer.Ordinal)];

    private static string WebApiSourceRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir != null && !Directory.Exists(Path.Combine(dir.FullName, "ScribeWorks.WebApi", "Features")))
        {
            dir = dir.Parent;
        }

        return dir == null
            ? throw new DirectoryNotFoundException("ScribeWorks.WebApi source folder not found above the test output.")
            : Path.Combine(dir.FullName, "ScribeWorks.WebApi");
    }

    private sealed class TempSource : IDisposable
    {
        public TempSource(string relativePath, string content)
        {
            Root = Directory.CreateTempSubdirectory("scribe-works-guard-").FullName;
            var path = Path.Combine(Root, relativePath);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllText(path, content);
        }

        public string Root { get; }

        public void Dispose() => Directory.Delete(Root, recursive: true);
    }

#pragma warning disable AG0018, AG0020 // the bad types below exist to be caught
    private sealed record BadFloats(float[] Values);

    private sealed record BadPrint(string Print);

    private sealed class TakesBlobs(IBlobStore blobs)
    {
        public IBlobStore Blobs { get; } = blobs;
    }

    private sealed class TakesKeys(IDataProtectionProvider keys)
    {
        public IDataProtectionProvider Keys { get; } = keys;
    }

    private sealed class TakesNeither(string name)
    {
        public string Name { get; } = name;
    }
#pragma warning restore AG0018, AG0020
}
