using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Contracts;

public partial class VoiceGoldenPrivacyTests
{
    [Test]
    public void Goldens_ShouldHoldNoPrintLongerThan64Base64Chars()
    {
        var files = Directory.GetFiles(VoiceGoldenDir(), "*.json");
        files.ShouldNotBeEmpty();

        foreach (var file in files)
        {
            var strings = StringsIn(Golden.Load($"voice-profiles/{Path.GetFileName(file)}")).ToList();
            strings.ShouldNotContain(s => LongBase64().IsMatch(s), $"{Path.GetFileName(file)} holds a long base64 string");
        }
    }

    private static IEnumerable<string> StringsIn(JsonNode? node) => node switch
    {
        JsonObject o => o.SelectMany(kv => StringsIn(kv.Value)),
        JsonArray a => a.SelectMany(StringsIn),
        JsonValue v when v.TryGetValue<string>(out var s) => [s],
        _ => [],
    };

    private static string VoiceGoldenDir()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var candidate = Path.Combine(dir.FullName, "contracts", "voice-profiles");
            if (Directory.Exists(candidate))
            {
                return candidate;
            }
        }

        throw new DirectoryNotFoundException("No contracts/voice-profiles above " + AppContext.BaseDirectory);
    }

    [GeneratedRegex("^[A-Za-z0-9+/]{65,}={0,2}$")]
    private static partial Regex LongBase64();
}
