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
        ("recordings", "create-request-server", typeof(Features.Recordings.Contracts.CreateRecordingRequest)),
        ("transcription", "options", typeof(Features.Transcription.Contracts.TranscriptionOptionsView)),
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
        ("vocabulary", "add-result", typeof(Features.Vocabulary.Contracts.AddTermResult)),
        ("vocabulary", "page-", typeof(Features.Vocabulary.Contracts.VocabularyPageView)),
        ("vocabulary", "term-row", typeof(Features.Vocabulary.Contracts.TermRowView)),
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
    public void Goldens_WhenAListHoldsAValueOutsideTheSet_ShouldNameTheItem()
    {
        var problems = new List<string>();
        Check(JsonNode.Parse("""{"tags":["red","blue",null]}"""), typeof(Tagged), "sample.json", "$", problems);

        problems.ShouldBe(["sample.json $.tags[1]: \"blue\" is not one of red, green", "sample.json $.tags[2]: null is not one of red, green"]);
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
    public void Goldens_WhenAnnotatedFieldIsMissing_ShouldFailUnlessNullable()
    {
        var problems = new List<string>();
        Check(JsonNode.Parse("""{"inner":{}}"""), typeof(Sample), "sample.json", "$", problems);

        problems.ShouldBe(["sample.json $.inner.colour: missing is not one of red, green"]);
    }

    [Test]
    public void Goldens_WhenValueIsNotAString_ShouldNotMatchTheSameText()
    {
        var problems = new List<string>();
        Check(JsonNode.Parse("""{"state":5,"inner":{"colour":true}}"""), typeof(Numbers), "sample.json", "$", problems);

        problems.ShouldBe(["sample.json $.state: 5 is not one of 5, 6", "sample.json $.inner.colour: true is not one of true, false"]);
    }

    [Test]
    public void Records_WhenAnnotated_ShouldBeInTheTable()
    {
        var goldens = GoldenFiles().Select(c => ((string)c.Arguments[0]!, (JsonNode?)Golden.Load((string)c.Arguments[0]!), (Type)c.Arguments[1]!));
        var annotated = typeof(PhoneValuesAttribute).Assembly.GetTypes().Where(HasPhoneValues);

        Uncovered(goldens, annotated).ShouldBeEmpty("These records carry [PhoneValues] but no golden holds an object for them");
    }

    [Test]
    public void Records_WhenNoGoldenHoldsAnObjectForARecord_ShouldNameIt()
    {
        var goldens = new[] { ("sample.json", JsonNode.Parse("""{"state":"awake","inner":null,"items":[]}"""), typeof(Sample)) };

        Uncovered(goldens, [typeof(Sample), typeof(SampleInner)]).ShouldBe([typeof(SampleInner).FullName!]);
    }

    [Test]
    public void Records_WhenAGoldenHoldsAnObjectForARecord_ShouldNotNameIt()
    {
        var goldens = new[] { ("sample.json", JsonNode.Parse("""{"state":"awake","inner":null,"items":[{"colour":"red"}]}"""), typeof(Sample)) };

        Uncovered(goldens, [typeof(Sample), typeof(SampleInner)]).ShouldBeEmpty();
    }

    private static void Check(JsonNode? node, Type type, string golden, string path, List<string> problems, HashSet<Type>? covered = null)
    {
        type = Unwrap(type);
        if (node is JsonArray array)
        {
            var element = ElementOf(type);
            for (var i = 0; i < array.Count; i++)
            {
                Check(array[i], element ?? type, golden, $"{path}[{i}]", problems, covered);
            }

            return;
        }

        if (node is not JsonObject json || Constructor(type) is not { } constructor)
        {
            return;
        }

        covered?.Add(type);
        foreach (var parameter in constructor.GetParameters())
        {
            var here = $"{path}.{JsonName(parameter.Name!)}";
            var found = TryGet(json, parameter.Name!, out var value);
            if (parameter.GetCustomAttribute<PhoneValuesAttribute>() is { } phone)
            {
                var nullable = new NullabilityInfoContext().Create(parameter).WriteState == NullabilityState.Nullable;
                if (value is JsonArray items)
                {
                    // A list of values: each item must be one of the set.
                    for (var i = 0; i < items.Count; i++)
                    {
                        if (!IsAllowed(items[i], phone, false))
                        {
                            problems.Add($"{golden} {here}[{i}]: {items[i]?.ToJsonString() ?? "null"} is not one of {string.Join(", ", phone.Values)}");
                        }
                    }
                }
                else if (!found ? !nullable : !IsAllowed(value, phone, nullable))
                {
                    var shown = found ? (value?.ToJsonString() ?? "null") : "missing";
                    problems.Add($"{golden} {here}: {shown} is not one of {string.Join(", ", phone.Values)}");
                }
            }
            else if (found)
            {
                Check(value, parameter.ParameterType, golden, here, problems, covered);
            }
        }
    }

    // Only a JSON string can be one of the set, so 5 or true never matches "5" or "true".
    private static bool IsAllowed(JsonNode? value, PhoneValuesAttribute phone, bool nullable)
        => value is null
            ? nullable
            : value.GetValueKind() == System.Text.Json.JsonValueKind.String && phone.Values.Contains(value.GetValue<string>());

    // The annotated records that none of the goldens holds a non-null object for, at the place the record says it sits.
    private static List<string> Uncovered(IEnumerable<(string Golden, JsonNode? Json, Type Record)> goldens, IEnumerable<Type> annotated)
    {
        var covered = new HashSet<Type>();
        foreach (var (golden, json, record) in goldens)
        {
            Check(json, record, golden, "$", [], covered);
        }

        return annotated.Where(t => !covered.Contains(t)).Select(t => t.FullName!).Order().ToList();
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

    private sealed record Tagged([param: PhoneValues("red", "green")] IReadOnlyList<string> Tags);

    private sealed record Numbers(
        [param: PhoneValues("5", "6")] string State,
        NumbersInner Inner);

    private sealed record NumbersInner([param: PhoneValues("true", "false")] string Colour);
}
