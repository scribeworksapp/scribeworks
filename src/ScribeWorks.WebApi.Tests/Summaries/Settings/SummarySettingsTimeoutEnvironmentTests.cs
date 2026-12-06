using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Tests.Summaries.Settings;

// SCRIBEWORKS_LLM_TIMEOUT_SECONDS wins over the stored value and locks its field, like the other SCRIBEWORKS_LLM_* variables.
[TestFixture]
public class SummarySettingsTimeoutEnvironmentTests : SummarySettingsFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new() { [LlmSetup.REQUEST_TIMEOUT_SECONDS_KEY] = "300" };

    [Test]
    public async Task PutSettings_WhenEnvSetsTimeout_ShouldKeepEnvValueAndReportLock()
    {
        var response = await Client.PutAsJsonAsync(SETTINGS, AdminRequest(timeoutSeconds: 90));
        var endpoint = (await response.Content.ReadFromJsonAsync<JsonNode>())!["admin"]!["endpoint"]!;

        endpoint["requestTimeoutSeconds"]!.GetValue<int>().ShouldBe(300);
        endpoint["lockedBy"]!["requestTimeoutSeconds"]!.GetValue<string>().ShouldBe("SCRIBEWORKS_LLM_TIMEOUT_SECONDS");
        endpoint["lockedBy"]!["contextTokens"].ShouldBeNull();
    }
}
