using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using ModelContextProtocol.Client;
using ModelContextProtocol.Protocol;

namespace ScribeWorks.WebApi.Tests.Agents.Mcp;

// An MCP client connected to a test host's /mcp as an agent acting for a person. It takes the seams an OAuth flow would end in:
// AgentConnectionsHelper approves the person, registers a client and issues the tokens through the app's own services.
// Requests go through the factory's in-memory handler.
public sealed class McpTestClient : IAsyncDisposable
{
    private const string CLIENT_NAME = "Claude";
    private const string CLIENT_SITE = "claude.ai";

    private static readonly JsonSerializerOptions ARGS_JSON = new(JsonSerializerDefaults.Web);

    private McpTestClient(McpClient client, Guid connectionId, string accessToken)
    {
        Client = client;
        ConnectionId = connectionId;
        AccessToken = accessToken;
    }

    public McpClient Client { get; }

    public Guid ConnectionId { get; }

    public string AccessToken { get; }

    // The agent of email's person, holding scope ("read" or "read rename").
    public static async Task<McpTestClient> ForAgentAsync(ApiTestFixture fixture, string email, string scope)
    {
        var (connectionId, accessToken, _) = await AgentConnectionsHelper.ConnectAsync(fixture, email, CLIENT_NAME, CLIENT_SITE, scope);
        var transport = new HttpClientTransport(
            new HttpClientTransportOptions
            {
                Endpoint = new Uri(await AgentConnectionsHelper.McpResourceAsync(fixture)),
                AdditionalHeaders = new Dictionary<string, string> { ["Authorization"] = $"Bearer {accessToken}" },
            },
            fixture.Factory.CreateClient(),
            ownsHttpClient: true);
        return new McpTestClient(await McpClient.CreateAsync(transport), connectionId, accessToken);
    }

    // Calls a tool with args given as an object (an anonymous object is fine) and returns whether it was a tool error, plus
    // its JSON: the structured result on success, or the error message as a JSON string on an error.
    public async Task<(bool IsError, JsonElement Json)> CallToolAsync(string name, object? args = null)
    {
        var arguments = args == null
            ? new Dictionary<string, object?>()
            : JsonSerializer.SerializeToElement(args, ARGS_JSON).EnumerateObject().ToDictionary(p => p.Name, p => (object?)p.Value);
        var result = await Client.CallToolAsync(name, arguments);
        var text = string.Concat(result.Content.OfType<TextContentBlock>().Select(block => block.Text));
        if (result.IsError == true)
        {
            return (true, JsonSerializer.SerializeToElement(text));
        }
        return (false, result.StructuredContent is { } structured ? structured : JsonDocument.Parse(text).RootElement.Clone());
    }

    public ValueTask DisposeAsync() => Client.DisposeAsync();
}
