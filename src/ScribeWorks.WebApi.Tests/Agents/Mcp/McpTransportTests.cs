using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Agents.OAuth.Stores;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.DeviceSessions;

namespace ScribeWorks.WebApi.Tests.Agents.Mcp;

// Who gets into /mcp: a valid agent access token for this server's /mcp, while the admin switch is on, and nobody else. The
// test host's public URL is http://localhost.
[TestFixture]
public class McpTransportTests : DeviceSignInFixture
{
    private const string RESOURCE_METADATA = "Bearer resource_metadata=\"http://localhost/.well-known/oauth-protected-resource/mcp\"";
    private const string AGENT = "agent@example.test";
    private const string INITIALIZE = """{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}""";

    [Test]
    public async Task Mcp_WithoutToken_Should401WithResourceMetadata()
    {
        using var response = await PostInitializeAsync(AnonymousClient, null);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Headers.WwwAuthenticate.ToString().ShouldBe(RESOURCE_METADATA);
        response.Headers.Location.ShouldBeNull();
    }

    [Test]
    public async Task Mcp_WithDeviceSecret_Should401()
    {
        var secret = SecretOf(await SignInPhoneAsync(Client));

        using var response = await PostInitializeAsync(AnonymousClient, secret);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Headers.WwwAuthenticate.ToString().ShouldStartWith(RESOURCE_METADATA);
    }

    // A browser session is a signed-in person on every other route; on /mcp it is nobody. The Test scheme stands in for the
    // cookie here: the policy names only the agent scheme, so no other scheme is consulted.
    [Test]
    public async Task Mcp_WithCookie_Should401()
    {
        using var signedInBrowser = ClientFor(await TestUsers.ApprovedAsync("browser@example.test"));
        (await signedInBrowser.GetAsync("/api/me")).StatusCode.ShouldBe(HttpStatusCode.OK);

        using var response = await PostInitializeAsync(signedInBrowser, null);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Headers.WwwAuthenticate.ToString().ShouldBe(RESOURCE_METADATA);
    }

    [Test]
    public async Task Mcp_WithUnknownToken_Should401AsInvalidToken()
    {
        using var response = await PostInitializeAsync(AnonymousClient, "not-a-real-token");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Headers.WwwAuthenticate.ToString().ShouldBe($"{RESOURCE_METADATA}, error=\"invalid_token\"");
    }

    [Test]
    public async Task Mcp_WithValidToken_ShouldAccept()
    {
        var (_, accessToken, _) = await AgentConnectionsHelper.ConnectAsync(this, AGENT, "Claude", "claude.ai", "read rename");

        using var response = await PostInitializeAsync(AnonymousClient, accessToken);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Mcp_WithRevokedToken_Should401()
    {
        var (_, accessToken, _) = await AgentConnectionsHelper.ConnectAsync(this, "revoked@example.test", "Claude", "claude.ai", "read");
        await AgentConnectionsHelper.InScopeAsync(this, async services =>
        {
            await services.GetRequiredService<IAgentTokens>().RevokeAsync(accessToken);
            return true;
        });

        using var response = await PostInitializeAsync(AnonymousClient, accessToken);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Headers.WwwAuthenticate.ToString().ShouldBe($"{RESOURCE_METADATA}, error=\"invalid_token\"");
    }

    [Test]
    public async Task Mcp_WhenPersonRejected_Should401()
    {
        var (_, accessToken, _) = await AgentConnectionsHelper.ConnectAsync(this, "rejected@example.test", "Claude", "claude.ai", "read");
        await TestUsers.RejectedAsync("rejected@example.test");

        using var response = await PostInitializeAsync(AnonymousClient, accessToken);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Mcp_WhenSwitchOff_Should403AgentsOff()
    {
        var (_, accessToken, _) = await AgentConnectionsHelper.ConnectAsync(this, "switched@example.test", "Claude", "claude.ai", "read");
        await SetSwitchAsync(false);
        try
        {
            using var response = await PostInitializeAsync(AnonymousClient, accessToken);

            response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
            ContractShape.AssertMatches(JsonNode.Parse(await response.Content.ReadAsStringAsync()), "mcp/error-agents-off.json");
            JsonNode.Parse(await response.Content.ReadAsStringAsync())!.ToJsonString().ShouldBe(Golden.Load("mcp/error-agents-off.json").ToJsonString());
        }
        finally
        {
            await SetSwitchAsync(true);
        }
    }

    [Test]
    public async Task Mcp_WhenSwitchOffAndNoToken_Should401NotAgentsOff()
    {
        await SetSwitchAsync(false);
        try
        {
            using var response = await PostInitializeAsync(AnonymousClient, null);

            response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        }
        finally
        {
            await SetSwitchAsync(true);
        }
    }

    [Test]
    public async Task DeviceBearer_OnApi_ShouldStillWork()
    {
        using var phone = PhoneWith(SecretOf(await SignInPhoneAsync(Client)));

        var response = await phone.GetAsync("/api/me");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    private Task SetSwitchAsync(bool on)
        => AgentConnectionsHelper.InScopeAsync(this, async services =>
        {
            await services.GetRequiredService<IAgentAccessSwitch>().SetAsync(on);
            return true;
        });

    private static async Task<HttpResponseMessage> PostInitializeAsync(HttpClient client, string? bearer)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/mcp") { Content = new StringContent(INITIALIZE, Encoding.UTF8, "application/json") };
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("text/event-stream"));
        if (bearer != null)
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
        }
        return await client.SendAsync(request);
    }
}
