using System.Net;
using System.Text.Json;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Tests.Agents.Gateway;

[TestFixture]
public class McpGatewayCollisionHttpTests : GatewayCollisionFixture
{
    [Test]
    public async Task Gateway_WhenConnectionSaveFails_Should503WithoutEscaping()
    {
        Harness.Mode = GatewayInsertCollisionMode.FailGatewayConnectionSave;
        using var response = await PostInitializeAsync("/mcp", WithHeader($"gw-http-save-fail-{Guid.NewGuid():N}@example.test"));

        response.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        document.RootElement.GetProperty("error").GetString().ShouldBe(GatewayConnectionUnavailableException.Error);
    }

    [Test]
    public async Task Gateway_WhenConnectionCollisionsExhaustRetries_Should503WithoutEscaping()
    {
        const string email = "gw-http-exhaust@example.test";
        Harness.Mode = GatewayInsertCollisionMode.AlwaysCompeteAndRevoke;
        using var response = await PostInitializeAsync("/mcp", WithHeader(email));

        response.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        document.RootElement.GetProperty("error").GetString().ShouldBe(GatewayConnectionUnavailableException.Error);
        document.RootElement.GetProperty("message").GetString().ShouldBe(GatewayConnectionUnavailableException.UserMessage);
    }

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