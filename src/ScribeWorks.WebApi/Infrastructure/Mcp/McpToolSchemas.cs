using System.Text.Json;
using System.Text.Json.Nodes;
using ModelContextProtocol.Protocol;

namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// Tightens the inputSchema the SDK generates for a tool: every object schema that lists its properties gets
// additionalProperties: false, so what an agent's model reads says that a misspelt argument is not a thing the tool takes.
// McpToolSchemaTightening calls it once per tool for the app's lifetime.
public static class McpToolSchemas
{
    public static void Tighten(Tool tool)
    {
        if (JsonNode.Parse(tool.InputSchema.GetRawText()) is not JsonObject schema)
        {
            return;
        }
        Close(schema);
        tool.InputSchema = JsonSerializer.SerializeToElement(schema);
    }

    private static void Close(JsonObject schema)
    {
        if (schema["properties"] is not JsonObject properties)
        {
            return;
        }
        schema["additionalProperties"] = false;
        foreach (var (_, property) in properties)
        {
            if (property is JsonObject child)
            {
                Close(child);
            }
        }
    }
}
