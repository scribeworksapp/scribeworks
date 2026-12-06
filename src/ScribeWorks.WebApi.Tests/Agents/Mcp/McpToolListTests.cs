using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Agents.Mcp;

// The tools an agent is offered: names, descriptions and input schemas are the contract (C4), compared whole. This host has no
// probe tools.
[TestFixture]
[CancelAfter(60000)]
public class McpToolListTests : ApiTestFixture
{
    [Test]
    public async Task ToolsList_ShouldMatchGolden()
    {
        await using var agent = await McpTestClient.ForAgentAsync(this, "lister@example.test", "read rename");

        var tools = await agent.Client.ListToolsAsync();

        var actual = new JsonArray(tools
            .OrderBy(tool => tool.Name, StringComparer.Ordinal)
            .Select(tool => (JsonNode?)new JsonObject
            {
                ["name"] = tool.Name,
                ["description"] = tool.Description,
                ["inputSchema"] = JsonNode.Parse(tool.JsonSchema.GetRawText()),
            })
            .ToArray());
        var golden = Golden.Load("mcp/tools-list.json");
        actual.ToJsonString(new JsonSerializerOptions { WriteIndented = true }).ShouldBe(golden.ToJsonString(new JsonSerializerOptions { WriteIndented = true }));
    }
}
