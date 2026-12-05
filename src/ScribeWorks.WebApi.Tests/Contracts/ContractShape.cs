using System.Text.Json;
using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Tests.Contracts;

/// <summary>
/// Compares a payload with a golden file by key set and JSON value kind, recursively. Values are not compared.
/// Every array element is checked against the golden's first element; null in the golden matches null or any kind.
/// </summary>
public static class ContractShape
{
    public static void AssertMatches(JsonNode? actual, string goldenPath)
    {
        var problems = new List<string>();
        Compare(Golden.Load(goldenPath), actual, "$", problems);
        problems.ShouldBeEmpty($"Payload does not match {goldenPath}");
    }

    private static void Compare(JsonNode? golden, JsonNode? actual, string path, List<string> problems)
    {
        var goldenKind = KindOf(golden);
        var actualKind = KindOf(actual);

        if (goldenKind == JsonValueKind.Null)
        {
            return;
        }

        if (goldenKind != actualKind)
        {
            problems.Add($"{path}: expected {goldenKind}, got {actualKind}");
            return;
        }

        if (golden is JsonObject goldenObject && actual is JsonObject actualObject)
        {
            CompareObjects(goldenObject, actualObject, path, problems);
        }
        else if (golden is JsonArray goldenArray && actual is JsonArray actualArray && goldenArray.Count > 0)
        {
            for (var i = 0; i < actualArray.Count; i++)
            {
                Compare(goldenArray[0], actualArray[i], $"{path}[{i}]", problems);
            }
        }
    }

    private static void CompareObjects(JsonObject golden, JsonObject actual, string path, List<string> problems)
    {
        foreach (var (key, goldenValue) in golden)
        {
            if (actual.ContainsKey(key))
            {
                Compare(goldenValue, actual[key], $"{path}.{key}", problems);
            }
            else
            {
                problems.Add($"{path}.{key}: missing");
            }
        }

        foreach (var (key, _) in actual)
        {
            if (!golden.ContainsKey(key))
            {
                problems.Add($"{path}.{key}: unexpected");
            }
        }
    }

    // True and False are one kind (boolean).
    private static JsonValueKind KindOf(JsonNode? node)
    {
        var kind = node?.GetValueKind() ?? JsonValueKind.Null;
        return kind == JsonValueKind.False ? JsonValueKind.True : kind;
    }
}
