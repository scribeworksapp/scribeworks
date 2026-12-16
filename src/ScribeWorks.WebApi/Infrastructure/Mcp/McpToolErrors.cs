using System.Text.Json;
using System.Text.Json.Serialization;
using ModelContextProtocol.Protocol;

namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// Every MCP tool runs its work through Run. A result always goes back as JSON text. When that JSON is an object it also goes
// in structuredContent; any other kind goes as text only, because the MCP spec types structuredContent as an object and
// clients built on the TypeScript SDK refuse the whole result otherwise. A BadRequestException, NotFoundException or
// ConflictException goes back as a tool result with isError: true and the exception's message, one sentence an agent can
// repeat (C4). Anything else is a bug, and the SDK reports it as one.
public static class McpToolErrors
{
    // S15: the one answer for an unknown, deleted or someone else's recording.
    public const string NO_RECORDING = "No recording with that id.";

    // A recording whose audio never arrived, so there is nothing to link to.
    public const string NO_AUDIO = "This recording has no audio stored, so there is no link to give.";

    // Without the rename scope.
    public const string NOT_ALLOWED_TO_RENAME = "This agent can read but not rename. Reconnect it with Rename ticked to allow it.";

    private static readonly JsonSerializerOptions JSON = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase, allowIntegerValues: false) },
    };

    public static async Task<CallToolResult> Run<T>(Func<Task<T>> work)
    {
        try
        {
            var json = JsonSerializer.SerializeToElement(await work(), JSON);
            return new CallToolResult
            {
                Content = [new TextContentBlock { Text = json.GetRawText() }],
                StructuredContent = json.ValueKind == JsonValueKind.Object ? json : null,
            };
        }
        catch (Exception error) when (error is BadRequestException or NotFoundException or ConflictException)
        {
            return Refusal(error.Message);
        }
    }

    // A tool result with isError: true and the message as its only text, the shape every refusal takes.
    public static CallToolResult Refusal(string message)
        => new()
        {
            IsError = true,
            Content = [new TextContentBlock { Text = message }],
        };
}
