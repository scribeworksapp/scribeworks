using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Tests.Contracts;

// Shared by the vocabulary and settings contract tests: the error body's shape, and a golden round trip through its C# type.
public static class ContractErrors
{
    // The reply's body has the golden's shape; field names the request field a 400 is about, and a reply without a field has no "field" key.
    public static async Task AssertShapeAsync(HttpResponseMessage response, string golden, string? field = null)
    {
        var body = await response.Content.ReadFromJsonAsync<JsonNode>();
        ContractShape.AssertMatches(body, golden);
        if (field == null)
        {
            body!.AsObject().ContainsKey("field").ShouldBeFalse();
        }
        else
        {
            body!["field"]!.GetValue<string>().ShouldBe(field);
        }
    }

    // The golden read into its record and written back has the golden's shape. Returns the record.
    public static T RoundTrip<T>(string goldenPath)
        where T : class
    {
        var record = Golden.Load(goldenPath).Deserialize<T>(JsonSerializerOptions.Web);
        record.ShouldNotBeNull();
        ContractShape.AssertMatches(JsonSerializer.SerializeToNode(record, JsonSerializerOptions.Web), goldenPath);
        return record;
    }
}
