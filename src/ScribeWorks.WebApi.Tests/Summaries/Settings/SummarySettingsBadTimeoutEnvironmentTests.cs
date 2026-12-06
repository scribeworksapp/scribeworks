using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Tests.Summaries.Settings;

// A SCRIBEWORKS_LLM_TIMEOUT_SECONDS that isn't a whole number from 10 to 3600 is ignored: the stored value applies and the
// field stays editable, so a typo can't lock it.
[TestFixture]
public class SummarySettingsBadTimeoutEnvironmentTests : SummarySettingsFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new() { [LlmSetup.REQUEST_TIMEOUT_SECONDS_KEY] = "5" };

    [Test]
    public async Task PutSettings_WhenEnvTimeoutOutOfRange_ShouldIgnoreItAndKeepFieldEditable()
    {
        var response = await Client.PutAsJsonAsync(SETTINGS, AdminRequest(timeoutSeconds: 90));
        var endpoint = (await response.Content.ReadFromJsonAsync<JsonNode>())!["admin"]!["endpoint"]!;
        await Client.PutAsJsonAsync(SETTINGS, AdminRequest());

        endpoint["requestTimeoutSeconds"]!.GetValue<int>().ShouldBe(90);
        endpoint["lockedBy"]!["requestTimeoutSeconds"].ShouldBeNull();
    }
}
