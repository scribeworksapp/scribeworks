using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Tests.Agents.Gateway;

[TestFixture]
public class McpGatewayCollisionHttpTests : GatewayCollisionFixture
{
    [Test]
    public async Task Gateway_WhenOAuthClientInsertFails_Should503WithExactBodyAndLog()
    {
        await RemoveGatewayClientAsync();
        Harness.Mode = GatewayInsertCollisionMode.FailGatewayOAuthClientSave;
        using var response = await PostInitializeAsync("/mcp", WithHeader($"gw-http-client-fail-{Guid.NewGuid():N}@example.test"));

        response.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        (await response.Content.ReadAsStringAsync()).ShouldBe(GatewayUnavailableJson);
        AgentConnectionLogs.Lines.ShouldContain(line =>
            line.StartsWith($"{LogLevel.Error}:", StringComparison.Ordinal)
            && line.Contains("Could not save the MCP gateway OAuth client.", StringComparison.Ordinal));
    }

    [Test]
    public async Task Gateway_WhenConnectionInsertFails_Should503WithExactBodyAndLog()
    {
        Harness.Mode = GatewayInsertCollisionMode.FailGatewayConnectionSave;
        using var response = await PostInitializeAsync("/mcp", WithHeader($"gw-http-connection-fail-{Guid.NewGuid():N}@example.test"));

        response.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        (await response.Content.ReadAsStringAsync()).ShouldBe(GatewayUnavailableJson);
        AgentConnectionLogs.Lines.ShouldContain(line =>
            line.StartsWith($"{LogLevel.Error}:", StringComparison.Ordinal)
            && line.Contains("Could not save the MCP gateway connection.", StringComparison.Ordinal));
    }

    [Test]
    public async Task Gateway_WhenConnectionCollisionsExhaustRetries_Should503WithoutEscaping()
    {
        const string email = "gw-http-exhaust@example.test";
        Harness.Mode = GatewayInsertCollisionMode.AlwaysCompeteAndRevoke;
        using var response = await PostInitializeAsync("/mcp", WithHeader(email));

        response.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        (await response.Content.ReadAsStringAsync()).ShouldBe(GatewayUnavailableJson);
    }

    private Task RemoveGatewayClientAsync()
        => UseAsync<AppDbContext>(async db =>
        {
            await db.AgentConnections.Where(c => c.ClientId == McpGatewayClient.ClientId).ExecuteDeleteAsync();
            await db.OAuthClients.Where(c => c.ClientId == McpGatewayClient.ClientId).ExecuteDeleteAsync();
        });

    private static Action<HttpRequestMessage> WithHeader(string email)
        => request => request.Headers.TryAddWithoutValidation(Header, email).ShouldBeTrue();

    private Task<HttpResponseMessage> PostInitializeAsync(string path, Action<HttpRequestMessage>? configure = null)
    {
        const string initialize = """{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}""";
        return PostMcpAsync(path, initialize, configure, path);
    }

    private Task<HttpResponseMessage> PostMcpAsync(string path, string json, Action<HttpRequestMessage>? configure, string rawTarget)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, path)
        {
            Content = new StringContent(json, System.Text.Encoding.UTF8, "application/json"),
        };
        request.Headers.TryAddWithoutValidation(McpGatewayTestRawTargetStartupFilter.RawTargetHeader, rawTarget).ShouldBeTrue();
        request.Headers.Accept.Add(new System.Net.Http.Headers.MediaTypeWithQualityHeaderValue("application/json"));
        request.Headers.Accept.Add(new System.Net.Http.Headers.MediaTypeWithQualityHeaderValue("text/event-stream"));
        configure?.Invoke(request);
        return AnonymousClient.SendAsync(request);
    }
}