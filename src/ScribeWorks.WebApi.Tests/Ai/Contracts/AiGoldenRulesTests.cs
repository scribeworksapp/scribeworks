using System.Text.RegularExpressions;

namespace ScribeWorks.WebApi.Tests.Ai.Contracts;

[TestFixture]
public partial class AiGoldenRulesTests
{
    [Test]
    public void NoGolden_ShouldHoldAKeyOrASpeakerHintsRow()
    {
        var problems = new List<string>();
        foreach (var name in AiGoldens.JsonNames())
        {
            var text = File.ReadAllText(Path.Combine(AiGoldens.Dir, name));
            if (KeyLike().IsMatch(text))
            {
                problems.Add($"{name}: a key-looking string");
            }

            if (text.Contains("speaker hints", StringComparison.OrdinalIgnoreCase))
            {
                problems.Add($"{name}: a Speaker hints row");
            }

            // A request may carry a key a person typed; a view never does.
            if (!name.EndsWith("-request.json", StringComparison.Ordinal) && text.Contains("\"apiKey\"", StringComparison.Ordinal))
            {
                problems.Add($"{name}: an apiKey property in a view");
            }
        }

        problems.ShouldBeEmpty();
    }

    [GeneratedRegex(@"\bsk-", RegexOptions.IgnoreCase)]
    private static partial Regex KeyLike();
}
