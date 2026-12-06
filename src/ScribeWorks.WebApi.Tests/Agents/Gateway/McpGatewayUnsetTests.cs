using System.Net;
using System.Net.Http.Headers;
using System.Text;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Tests.Agents.Gateway;

[TestFixture]
public class McpGatewayUnsetTests : Agents.Data.AgentsDataFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
        services.AddSingleton<IStartupFilter, McpGatewayTestRawTargetStartupFilter>();

    private const string Header = "x-gateway-email";

    [Test]
    public async Task Gateway_WhenSettingUnset_ShouldIgnoreTheHeader()
    {
        const string email = "gateway-unset@example.test";
        await TestUsers.ApprovedAsync(email);
        using var request = new HttpRequestMessage(HttpMethod.Post, "/mcp")
        {
            Content = new StringContent(
                """{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}""",
                Encoding.UTF8,
                "application/json"),
        };
        request.Headers.TryAddWithoutValidation(McpGatewayTestRawTargetStartupFilter.RawTargetHeader, "/mcp").ShouldBeTrue();
        request.Headers.TryAddWithoutValidation(Header, email).ShouldBeTrue();
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("text/event-stream"));

        using var response = await AnonymousClient.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Headers.WwwAuthenticate.ToString().ShouldBe("Bearer resource_metadata=\"http://localhost/.well-known/oauth-protected-resource/mcp\"");
    }
}