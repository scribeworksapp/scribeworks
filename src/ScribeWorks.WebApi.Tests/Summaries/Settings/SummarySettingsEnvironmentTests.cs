using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Tests.Summaries.Settings;

// With the SCRIBEWORKS_LLM_* variables set, they win per field and lock it (D12, S20).
[TestFixture]
public class SummarySettingsEnvironmentTests : SummarySettingsFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [LlmSetup.BASE_URL_KEY] = "http://ollama.example.com:11434/v1",
        [LlmSetup.API_KEY_KEY] = "env-key-9z8y",
        [LlmSetup.MODEL_KEY] = "qwen2.5:7b",
    };

    [Test]
    public async Task PutSettings_WhenEnvSetsBaseUrl_ShouldKeepEnvValueAndReportLock()
    {
        var response = await Client.PutAsJsonAsync(SETTINGS, AdminRequest("typed-key-1234", "https://openrouter.ai/api/v1", "other-model"));
        var endpoint = (await response.Content.ReadFromJsonAsync<JsonNode>())!["admin"]!["endpoint"]!;

        endpoint["baseUrl"]!.GetValue<string>().ShouldBe("http://ollama.example.com:11434/v1");
        endpoint["model"]!.GetValue<string>().ShouldBe("qwen2.5:7b");
        endpoint["keyHint"]!.GetValue<string>().ShouldBe("9z8y");
        endpoint["contextTokens"]!.GetValue<int>().ShouldBe(8192);
        endpoint["lockedBy"]!["baseUrl"]!.GetValue<string>().ShouldBe("SCRIBEWORKS_LLM_BASE_URL");
        endpoint["lockedBy"]!["apiKey"]!.GetValue<string>().ShouldBe("SCRIBEWORKS_LLM_API_KEY");
        endpoint["lockedBy"]!["model"]!.GetValue<string>().ShouldBe("SCRIBEWORKS_LLM_MODEL");
        endpoint["lockedBy"]!["contextTokens"].ShouldBeNull();
    }

    [Test]
    public async Task PutSettings_WhenEnvSetsKeyAndClearApiKey_ShouldIgnoreTheFlag()
    {
        var body = System.Text.Json.JsonSerializer.SerializeToNode(AdminRequest(null))!.AsObject();
        body["clearApiKey"] = true;

        var response = await Client.PutAsJsonAsync(SETTINGS, body);
        var endpoint = (await response.Content.ReadFromJsonAsync<JsonNode>())!["admin"]!["endpoint"]!;

        endpoint["hasKey"]!.GetValue<bool>().ShouldBeTrue();
        endpoint["keyHint"]!.GetValue<string>().ShouldBe("9z8y");
    }

    [Test]
    public async Task GetSettings_WhenEnvSetsEndpoint_ShouldNameEnvHostToMembers()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("env-member@example.test"));

        var privacy = (await member.GetFromJsonAsync<JsonNode>(SETTINGS))!["privacy"]!;

        privacy["host"]!.GetValue<string>().ShouldBe("ollama.example.com");
        privacy["model"]!.GetValue<string>().ShouldBe("qwen2.5:7b");
    }
}
