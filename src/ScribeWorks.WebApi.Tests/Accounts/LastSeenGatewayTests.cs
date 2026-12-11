using System.Net.Http.Headers;
using ScribeWorks.WebApi.Tests.Agents.Gateway;

namespace ScribeWorks.WebApi.Tests.Accounts;

// D31: an MCP gateway request for an Approved person counts as use (the gateway signs in through the proxy path).
[TestFixture]
public class LastSeenGatewayTests : McpGatewayFixture
{
    private const string INITIALIZE = """{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}""";

    [Test]
    public async Task McpGatewayRequest_ShouldTouch()
    {
        const string email = "seen.gateway@example.test";
        await TestUsers.ApprovedAsync(email);
        await LastSeenRead.ClearAsync(this, email);
        using var request = new HttpRequestMessage(HttpMethod.Post, "/mcp") { Content = new StringContent(INITIALIZE, System.Text.Encoding.UTF8, "application/json") };
        request.Headers.TryAddWithoutValidation(McpGatewayTestRawTargetStartupFilter.RawTargetHeader, "/mcp").ShouldBeTrue();
        request.Headers.TryAddWithoutValidation(Header, email).ShouldBeTrue();
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("text/event-stream"));

        using var response = await AnonymousClient.SendAsync(request);

        (await LastSeenRead.OfAsync(this, email)).ShouldBe(Clock.GetUtcNow());
    }
}
