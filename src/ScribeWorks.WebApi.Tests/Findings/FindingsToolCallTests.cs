using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Findings;
using ScribeWorks.WebApi.Tests.Agents.Mcp;

namespace ScribeWorks.WebApi.Tests.Findings;

// What leaves the server for an agent's tool calls, seen from a collector on this machine.
[TestFixture]
[CancelAfter(90000)]
public class FindingsToolCallTests : ApiTestFixture
{
    private readonly StubCollector _collector = new();

    protected override Dictionary<string, string?> ExtraConfig => new(base.ExtraConfig)
    {
        [FindingsSettings.COLLECTOR_KEY] = _collector.Address,
        ["SCRIBEWORKS_PUBLIC_URL"] = "https://scribe.example.com",
    };

    [OneTimeTearDown]
    public async Task StopCollector() => await _collector.DisposeAsync();

    [Test]
    public async Task ToolCalls_WhenSwitchedOffAndOnAgain_ShouldSendOnlyTheOnesMadeWhileOn()
    {
        const string email = "agent-person@example.test";
        await using var agent = await McpTestClient.ForAgentAsync(this, email, "read");
        using var person = ClientFor(email);
        var personId = (await person.GetFromJsonAsync<JsonNode>("/api/findings"))!["start"]!["person"]!.GetValue<string>();

        // Still waiting when the switch goes off, so it is dropped.
        await agent.CallToolAsync("list_action_items");
        await SwitchAsync(false);
        await agent.CallToolAsync("list_vocabulary");
        await SwitchAsync(true);
        await agent.CallToolAsync("list_recordings");
        await agent.CallToolAsync("rename_recording", new { id = Guid.NewGuid(), title = "A private title" });

        var batch = await _collector.NextAsync();

        batch["app"]!.GetValue<string>().ShouldBe("ScribeWorks");
        var events = batch["events"]!.AsArray();
        events.Select(e => (e!["name"]!.GetValue<string>(), e["outcome"]!.GetValue<string>()))
            .ShouldBe([("list_recordings", "ok"), ("rename_recording", "error")], "a call the scope filter refused counts, one made while off doesn't");
        events.ShouldAllBe(e => e!["installation"]!.GetValue<string>() == "scribe.example.com", "the public host, not the one the request came to");
        events.ShouldAllBe(e => e!["person"]!.GetValue<string>() == personId, "the id the web app sends");
        batch.ToJsonString().ShouldNotContain("private title");
        batch.ToJsonString().ShouldNotContain(email);
        _collector.HasMore.ShouldBeFalse();
    }

    private async Task SwitchAsync(bool enabled)
        => (await Client.PutAsJsonAsync("/api/admin/findings", new { enabled })).EnsureSuccessStatusCode();
}
