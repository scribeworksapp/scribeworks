using System.Reflection;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Contracts;

/// <summary>
/// The goldens are the JSON of the contract records. Each field marked [PhoneValues] must hold one of its values in every golden that
/// has it. The walk follows the record's own properties, so a name such as "state" is only checked where the record says so.
/// </summary>
public class PhoneValuesTests
{
    // Each pattern is a folder and a file-name prefix under src/contracts, and the record the files are the JSON of.
    private static readonly (string Folder, string Prefix, Type Record)[] Table =
    [
        ("recordings", "recording-page", typeof(Features.Recordings.Contracts.RecordingPageView)),
        ("speakers", "recording-page", typeof(Features.Recordings.Contracts.RecordingPageView)),
        ("recordings", "recordings-page", typeof(Features.Recordings.Contracts.RecordingsPageView)),
        ("identity", "me", typeof(Features.Accounts.MeView)),
        ("identity", "auth-options", typeof(Infrastructure.Identity.Google.AuthOptionsView)),
        ("identity", "sign-up-settings.json", typeof(Features.Accounts.SignUp.SignUpSettingsView)),
        ("identity", "sign-up-settings-request", typeof(Features.Accounts.SignUp.SignUpSettingsRequest)),
        ("ai", "quick-setup-request", typeof(Features.Ai.Setup.QuickSetupRequest)),
        ("ai", "recording-ai", typeof(Features.Ai.Contracts.RecordingAiView)),
        ("ai", "settings-", typeof(Features.Ai.Contracts.AiSettingsView)),
        ("cleanup", "cleanup-", typeof(Features.Cleanup.Contracts.CleanupView)),
        ("cleanup", "request", typeof(Features.Cleanup.Contracts.CleanupRequest)),
        ("cleanup-settings", "admin", typeof(Features.CleanupSettings.Contracts.CleanupSettingsView)),
        ("cleanup-settings", "member", typeof(Features.CleanupSettings.Contracts.CleanupSettingsView)),
        ("cleanup-settings", "not-set-up", typeof(Features.CleanupSettings.Contracts.CleanupSettingsView)),
        ("cleanup-settings", "request", typeof(Features.CleanupSettings.Contracts.UpdateCleanupSettingsRequest)),
        ("setup", "admin-setup", typeof(Features.Setup.AdminSetupView)),
        ("summaries", "summary-card-", typeof(Features.Summaries.Contracts.SummaryCardView)),
        ("vocabulary", "add-request", typeof(Features.Vocabulary.Contracts.AddTermRequest)),
        ("vocabulary", "phone", typeof(Features.Vocabulary.Contracts.PhoneVocabularyView)),
        ("voice-profiles", "chunk-result-", typeof(Features.VoiceProfiles.Contracts.ChunkResult)),
        ("voice-profiles", "phone-voice-profile-", typeof(Features.VoiceProfiles.Contracts.PhoneVoiceProfile)),
        ("voice-profiles", "test-result", typeof(Features.VoiceProfiles.Contracts.TestResult)),
        ("voice-profiles", "voice-profile-page-", typeof(Features.VoiceProfiles.Contracts.VoiceProfilePage)),
    ];

    private static IEnumerable<TestCaseData> GoldenFiles()
    {
        var root = Path.GetDirectoryName(Path.GetFullPath(Path.Combine(ContractsFolder(), "README.md")))!;
        foreach (var (folder, prefix, record) in Table)
        {
            var files = Directory.GetFiles(Path.Combine(root, folder), "*.json")
                .Select(Path.GetFileName)
                .Where(name => name!.StartsWith(prefix, StringComparison.Ordinal))
                .Order()
                .ToList();
            files.ShouldNotBeEmpty($"No golden in {folder} starts with {prefix}");
            foreach (var file in files)
            {
                yield return new TestCaseData($"{folder}/{file}", record).SetArgDisplayNames($"{folder}/{file}");
            }
        }
    }

    [TestCaseSource(nameof(GoldenFiles))]
    public void Goldens_WhenFieldHasPhoneValues_ShouldHoldOneOfThem(string golden, Type record)
    {
        var problems = new List<string>();
        Check(Golden.Load(golden), record, golden, "$", problems);
        problems.ShouldBeEmpty();
    }

    [Test]
    public void Goldens_WhenValueIsNotInTheSet_ShouldNameFileFieldAndValue()
    {
        var problems = new List<string>();
        Check(JsonNode.Parse("""{"state":"sleeping","inner":{"colour":"red"},"items":[{"colour":"blue"}]}"""), typeof(Sample), "sample.json", "$", problems);

        problems.ShouldBe(["sample.json $.state: \"sleeping\" is not one of awake, asleep", "sample.json $.items[0].colour: \"blue\" is not one of red, green"]);
    }

    [Test]
    public void Goldens_WhenNullableFieldIsNull_ShouldPass()
    {
        var problems = new List<string>();
        Check(JsonNode.Parse("""{"state":null,"inner":null,"items":[]}"""), typeof(Sample), "sample.json", "$", problems);

        problems.ShouldBeEmpty();
    }

    [Test]
    public void Goldens_WhenNotNullableFieldIsNull_ShouldFail()
    {
        var problems = new List<string>();
        Check(JsonNode.Parse("""{"state":"awake","inner":{"colour":null}}"""), typeof(Sample), "sample.json", "$", problems);

        problems.ShouldBe(["sample.json $.inner.colour: null is not one of red, green"]);
    }

    [Test]
    public void Records_WhenAnnotated_ShouldBeInTheTable()
    {
        var reachable = new HashSet<Type>();
        foreach (var (_, _, record) in Table)
        {
            Walk(record, reachable);
        }

        var missing = typeof(PhoneValuesAttribute).Assembly.GetTypes()
            .Where(HasPhoneValues)
            .Where(t => !reachable.Contains(t))
            .Select(t => t.FullName)
            .Order()
            .ToList();

        missing.ShouldBeEmpty("These records carry [PhoneValues] but no golden in the table reaches them");
    }

    private static void Check(JsonNode? node, Type type, string golden, string path, List<string> problems)
    {
        type = Unwrap(type);
        if (node is JsonArray array)
        {
            var element = ElementOf(type);
            for (var i = 0; i < array.Count; i++)
            {
                Check(array[i], element ?? type, golden, $"{path}[{i}]", problems);
            }

            return;
        }

        if (node is not JsonObject json || Constructor(type) is not { } constructor)
        {
            return;
        }

        foreach (var parameter in constructor.GetParameters())
        {
            if (!TryGet(json, parameter.Name!, out var value))
            {
                continue;
            }

            var here = $"{path}.{JsonName(parameter.Name!)}";
            if (parameter.GetCustomAttribute<PhoneValuesAttribute>() is { } phone)
            {
                var text = TextOf(value);
                var nullable = new NullabilityInfoContext().Create(parameter).WriteState == NullabilityState.Nullable;
                if (text is null ? !nullable : !phone.Values.Contains(text))
                {
                    var shown = text is null ? "null" : $"\"{text}\"";
                    problems.Add($"{golden} {here}: {shown} is not one of {string.Join(", ", phone.Values)}");
                }
            }
            else
            {
                Check(value, parameter.ParameterType, golden, here, problems);
            }
        }
    }

    private static void Walk(Type type, HashSet<Type> seen)
    {
        type = Unwrap(type);
        if (ElementOf(type) is { } element)
        {
            Walk(element, seen);
            return;
        }

        if (Constructor(type) is not { } constructor || !seen.Add(type))
        {
            return;
        }

        foreach (var parameter in constructor.GetParameters())
        {
            Walk(parameter.ParameterType, seen);
        }
    }

    private static bool HasPhoneValues(Type type)
        => Constructor(type)?.GetParameters().Any(p => p.IsDefined(typeof(PhoneValuesAttribute))) == true;

    // Only the server's own records (and this file's samples) are walked; strings, numbers, dates and collections of them are not.
    private static ConstructorInfo? Constructor(Type type)
        => (type.Assembly == typeof(PhoneValuesAttribute).Assembly || type.Assembly == typeof(PhoneValuesTests).Assembly) && !type.IsAbstract && !type.IsEnum
            ? type.GetConstructors().OrderByDescending(c => c.GetParameters().Length).FirstOrDefault()
            : null;

    private static Type Unwrap(Type type) => Nullable.GetUnderlyingType(type) ?? type;

    private static Type? ElementOf(Type type)
    {
        if (type.IsArray)
        {
            return type.GetElementType();
        }

        var isList = type != typeof(string) && type.IsGenericType && type.GetGenericArguments().Length == 1 && typeof(System.Collections.IEnumerable).IsAssignableFrom(type);
        return isList ? type.GetGenericArguments()[0] : null;
    }

    private static string? TextOf(JsonNode? value)
    {
        if (value is null)
        {
            return null;
        }

        return value.GetValueKind() == System.Text.Json.JsonValueKind.String ? value.GetValue<string>() : value.ToJsonString();
    }

    private static string JsonName(string name) => char.ToLowerInvariant(name[0]) + name[1..];

    private static bool TryGet(JsonObject json, string name, out JsonNode? value)
    {
        foreach (var (key, node) in json)
        {
            if (string.Equals(key, name, StringComparison.OrdinalIgnoreCase))
            {
                value = node;
                return true;
            }
        }

        value = null;
        return false;
    }

    private static string ContractsFolder()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var candidate = Path.Combine(dir.FullName, "contracts");
            if (File.Exists(Path.Combine(candidate, "README.md")))
            {
                return candidate;
            }
        }

        throw new DirectoryNotFoundException("No folder with contracts/README.md above " + AppContext.BaseDirectory);
    }

    private sealed record Sample(
        [param: PhoneValues("awake", "asleep")] string? State,
        SampleInner? Inner,
        IReadOnlyList<SampleInner>? Items);

    private sealed record SampleInner([param: PhoneValues("red", "green")] string Colour);
}
