using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.OAuth.Data;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Agents.Activity;
using ScribeWorks.WebApi.Features.Agents.Connections;
using ScribeWorks.WebApi.Features.Agents.OAuth.Stores;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Infrastructure.Mcp;
using ScribeWorks.WebApi.Tests.Agents.Mcp;

namespace ScribeWorks.WebApi.Tests.Agents.Gateway;

[TestFixture]
public class McpGatewayTests : McpGatewayFixture
{
    [Test]
    public async Task Gateway_WhenLocalPartUsesDotsAndPlusTag_ShouldAccept()
    {
        const string email = "first.last+tag@example.com";
        var usersBefore = await UserCountAsync();
        using var response = await PostInitializeAsync("/mcp", WithHeader(email));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await UserCountAsync()).ShouldBe(usersBefore + 1);
    }

    [Test]
    public async Task Gateway_WhenHeaderIsPaddedValidEmail_ShouldTrimAndAccept()
    {
        const string email = "gw-padded-valid@example.test";
        var padded = $"  {email}  ";
        await TestUsers.ApprovedAsync(email);
        var usersAfterSetup = await UserCountAsync();
        var person = ClientFor(email);
        await AgentTestRecordings.UploadAsync(person, "Padded header ok", []);
        using var response = await CallToolAsync(ListRecordingsTool.NAME, "{}", padded);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var json = await ToolResultAsync(response);
        json.GetProperty("recordings").EnumerateArray().Single().GetProperty("title").GetString().ShouldBe("Padded header ok");
        (await UserCountAsync()).ShouldBe(usersAfterSetup);
    }

    [TestCase("a@.")]
    [TestCase("a@x")]
    [TestCase("@x.com")]
    [TestCase("a@x..com")]
    [TestCase("a@-x.com")]
    [TestCase("<a@x.com>")]
    [TestCase(".user@example.com")]
    [TestCase("user.@example.com")]
    [TestCase("user..name@example.com")]
    public async Task Gateway_WhenHeaderIsNotAValidMailbox_Should401WithoutCreatingAUser(string headerValue)
    {
        var usersBefore = await UserCountAsync();
        using var response = await PostInitializeAsync("/mcp", request => request.Headers.TryAddWithoutValidation(Header, headerValue).ShouldBeTrue());

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await UserCountAsync()).ShouldBe(usersBefore);
    }

    [Test]
    public async Task Gateway_WhenHeaderSet_ShouldCallAToolAsThatPerson()
    {
        const string email = "gateway-tool@example.test";
        await TestUsers.ApprovedAsync(email);
        var person = ClientFor(email);
        await AgentTestRecordings.UploadAsync(person, "My gateway note", []);
        using var response = await CallToolAsync(ListRecordingsTool.NAME, "{}", email);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var json = await ToolResultAsync(response);
        json.GetProperty("recordings").EnumerateArray().Single().GetProperty("title").GetString().ShouldBe("My gateway note");
    }

    [Test]
    public async Task Gateway_WhenSecondCall_ShouldReuseTheSameConnection()
    {
        const string email = "gateway-reuse@example.test";
        await TestUsers.ApprovedAsync(email);
        await AgentTestRecordings.UploadAsync(ClientFor(email), "Once", []);
        using var first = await CallToolAsync(ListRecordingsTool.NAME, "{}", email);
        using var second = await CallToolAsync(ListRecordingsTool.NAME, "{}", email);

        first.StatusCode.ShouldBe(HttpStatusCode.OK);
        second.StatusCode.ShouldBe(HttpStatusCode.OK);
        var connections = await GatewayConnectionsAsync(email);
        connections.Count.ShouldBe(1);
        var activity = await ActivityAsync(email);
        activity.Select(row => row.ConnectionId).Distinct().ShouldBe([connections[0].Id]);
        activity.Count.ShouldBe(2);
    }

    [Test]
    public async Task Gateway_WhenTwoFirstCallsRace_ShouldSmokeTestOneLiveConnection()
    {
        const string email = "gateway-race@example.test";
        await TestUsers.ApprovedAsync(email);
        var tasks = Enumerable.Range(0, 2)
            .Select(_ => CallToolAsync(ListRecordingsTool.NAME, "{}", email))
            .ToArray();
        var responses = await Task.WhenAll(tasks);
        try
        {
            responses.ShouldAllBe(r => r.StatusCode == HttpStatusCode.OK);
            (await GatewayConnectionsAsync(email)).Count.ShouldBe(1);
        }
        finally
        {
            foreach (var response in responses)
            {
                response.Dispose();
            }
        }
    }

    [Test]
    public async Task Gateway_WhenHeaderRepeatedOrBlank_ShouldFallBackToTheBearer()
    {
        const string email = "gateway-bearer@example.test";
        await TestUsers.ApprovedAsync(email);
        var person = ClientFor(email);
        await AgentTestRecordings.UploadAsync(person, "Bearer won", []);
        var (_, accessToken, _) = await ConnectAsync(email);
        using var response = await PostInitializeAsync(
            "/mcp",
            request =>
            {
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
                request.Headers.TryAddWithoutValidation(Header, ["imposter-a@example.test", "imposter-b@example.test"]).ShouldBeTrue();
            });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        using var tool = await CallToolWithRepeatedGatewayHeaderAsync(ListRecordingsTool.NAME, "{}", accessToken);
        tool.StatusCode.ShouldBe(HttpStatusCode.OK);
        var json = await ToolResultAsync(tool);
        json.GetProperty("recordings").EnumerateArray().Single().GetProperty("title").GetString().ShouldBe("Bearer won");
    }

    [TestCase("a@.")]
    [TestCase("a@x")]
    [TestCase("@x.com")]
    [TestCase("a@x..com")]
    [TestCase("a@-x.com")]
    [TestCase("<a@x.com>")]
    [TestCase("a@x.com,b")]
    [TestCase("a;b@x.com")]
    [TestCase("a@b.com,c@d.com")]
    [TestCase("a@b.com;d@e.com")]
    [TestCase("a @b.com")]
    [TestCase("a@@b.com")]
    [TestCase("")]
    public async Task Gateway_WhenHeaderIsNotOneUsableEmailWithBearer_ShouldKeepTheBearer(string headerValue)
    {
        var email = BearerValidationEmail(headerValue);
        await TestUsers.ApprovedAsync(email);
        var person = ClientFor(email);
        await AgentTestRecordings.UploadAsync(person, "Bearer kept me", []);
        var (_, accessToken, _) = await ConnectAsync(email);
        using var response = await CallToolWithOptionalHeaderAsync(
            ListRecordingsTool.NAME,
            "{}",
            headerValue.Length > 0 ? headerValue : "   ",
            accessToken);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var json = await ToolResultAsync(response);
        json.GetProperty("recordings").EnumerateArray().Single().GetProperty("title").GetString().ShouldBe("Bearer kept me");
    }

    [TestCase("a@.")]
    [TestCase("a@x")]
    [TestCase("@x.com")]
    [TestCase("a@x..com")]
    [TestCase("a@-x.com")]
    [TestCase("<a@x.com>")]
    [TestCase("a@x.com,b")]
    [TestCase("a;b@x.com")]
    [TestCase("a@b.com,c@d.com")]
    [TestCase("a@b.com;d@e.com")]
    [TestCase("a @b.com")]
    [TestCase("a@@b.com")]
    [TestCase("")]
    public async Task Gateway_WhenHeaderIsNotOneUsableEmailWithoutBearer_Should401(string headerValue)
    {
        _ = BearerValidationEmail(headerValue);
        using var response = await PostInitializeAsync(
            "/mcp",
            request =>
            {
                if (headerValue.Length > 0)
                {
                    request.Headers.TryAddWithoutValidation(Header, headerValue).ShouldBeTrue();
                }
                else
                {
                    request.Headers.TryAddWithoutValidation(Header, "   ").ShouldBeTrue();
                }
            });

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Headers.WwwAuthenticate.ToString().ShouldBe(ResourceMetadata);
    }

    [Test]
    public async Task Gateway_WhenPersonIsPending_ShouldBe401()
    {
        const string email = "gateway-pending@example.test";
        await TestUsers.PendingAsync(email);

        using var response = await PostInitializeAsync("/mcp", WithHeader(email));

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Headers.WwwAuthenticate.ToString().ShouldBe(ResourceMetadata);
    }

    [Test]
    public async Task Gateway_WhenPersonIsRejected_ShouldBe401()
    {
        const string email = "gateway-rejected@example.test";
        await TestUsers.RejectedAsync(email);

        using var response = await PostInitializeAsync("/mcp", WithHeader(email));

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Headers.WwwAuthenticate.ToString().ShouldBe(ResourceMetadata);
    }

    [Test]
    public async Task Gateway_WhenAgentsAreOff_ShouldRefuseBeforeCreatingAnything()
    {
        const string email = "gateway-agents-off@example.test";
        var usersBefore = await UserCountAsync();
        var connectionsBefore = await TotalGatewayConnectionsAsync();
        await UseAsync<IAgentAccessSwitch>(s => s.SetAsync(false));
        try
        {
            using var response = await PostInitializeAsync("/mcp", WithHeader(email));

            response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
            (await UserCountAsync()).ShouldBe(usersBefore);
            (await TotalGatewayConnectionsAsync()).ShouldBe(connectionsBefore);
        }
        finally
        {
            await UseAsync<IAgentAccessSwitch>(s => s.SetAsync(true));
        }
    }

    [Test]
    public async Task Gateway_WhenAnOAuthClientIsNamedMcpGateway_ShouldNotShareItsConnection()
    {
        const string email = "gateway-oauth-name@example.test";
        await TestUsers.ApprovedAsync(email);
        using var _ = await CallToolAsync(ListRecordingsTool.NAME, "{}", email);
        var gatewayId = (await GatewayConnectionsAsync(email)).Single().Id;
        var oauthConnectionId = await ConnectOAuthNamedMcpGatewayAsync(email);

        oauthConnectionId.ShouldNotBe(gatewayId);
        (await GatewayConnectionsAsync(email)).Single().Id.ShouldBe(gatewayId);
        (await AllConnectionsAsync(email)).Count.ShouldBe(2);
    }

    [Test]
    public async Task Gateway_WhenAnOAuthClientNamedMcpGatewayConnects_ShouldNotRevokeTheGatewayConnection()
    {
        const string email = "gateway-oauth-revoke@example.test";
        await TestUsers.ApprovedAsync(email);
        using var _ = await CallToolAsync(ListRecordingsTool.NAME, "{}", email);
        var gatewayId = (await GatewayConnectionsAsync(email)).Single().Id;
        await ConnectOAuthNamedMcpGatewayAsync(email);

        var live = await AllConnectionsAsync(email);
        live.Count.ShouldBe(2);
        live.Select(c => c.Id).ShouldContain(gatewayId);
    }

    [Test]
    public async Task Gateway_WhenConnectionRevoked_ShouldStartANewOneOnTheNextCall()
    {
        const string email = "gateway-revoke@example.test";
        await TestUsers.ApprovedAsync(email);
        using var firstCall = await CallToolAsync(ListRecordingsTool.NAME, "{}", email);
        var firstId = (await GatewayConnectionsAsync(email)).Single().Id;
        var userId = await UserIdAsync(email);
        await UseAsync<IAgentConnections>(c => c.RevokeAsync(userId, firstId));
        using var secondCall = await CallToolAsync(ListRecordingsTool.NAME, "{}", email);

        var connections = await GatewayConnectionsAsync(email);
        connections.Count.ShouldBe(1);
        connections[0].Id.ShouldNotBe(firstId);
    }

    [Test]
    public async Task Gateway_WhenHeaderSet_ShouldAllowRename()
    {
        const string email = "gateway-rename@example.test";
        await TestUsers.ApprovedAsync(email);
        var person = ClientFor(email);
        var id = await AgentTestRecordings.UploadAsync(person, "Before", []);
        var args = JsonSerializer.Serialize(new { recording = id, title = "After" });
        using var response = await CallToolAsync(RenameRecordingTool.NAME, args, email);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var json = await ToolResultAsync(response);
        json.GetProperty("recording").GetProperty("title").GetString().ShouldBe("After");
    }

    [Test]
    public async Task Gateway_WhenUsedAfterTheRefreshLifetime_ShouldStayActive()
    {
        const string email = "gateway-refresh@example.test";
        await TestUsers.ApprovedAsync(email);
        using var before = await CallToolAsync(ListRecordingsTool.NAME, "{}", email);
        var connectionId = (await GatewayConnectionsAsync(email)).Single().Id;
        Clock.Advance(OAuthLifetimes.RefreshToken + TimeSpan.FromMinutes(1));
        using var after = await CallToolAsync(ListRecordingsTool.NAME, "{}", email);

        (await GatewayConnectionsAsync(email)).Single().Id.ShouldBe(connectionId);
        using var me = ClientFor(email);
        var page = await me.GetAsync("/api/agents");
        page.StatusCode.ShouldBe(HttpStatusCode.OK);
        using var document = JsonDocument.Parse(await page.Content.ReadAsStringAsync());
        document.RootElement.GetProperty("agents").EnumerateArray().Single().GetProperty("status").GetString()
            .ShouldBe("active");
    }

    [Test]
    public async Task Gateway_WhenRawTargetHasAQuery_ShouldTrustTheHeader()
    {
        const string email = "gateway-query@example.test";
        await TestUsers.ApprovedAsync(email);

        using var response = await PostInitializeAsync(
            "/mcp",
            WithHeader(email),
            rawTarget: "/mcp?x=1");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Gateway_WhenRawTargetIsAbsoluteForm_ShouldIgnoreTheHeader()
    {
        const string email = "gateway-absolute@example.test";
        await TestUsers.ApprovedAsync(email);

        using var response = await PostInitializeAsync(
            "/mcp",
            WithHeader(email),
            rawTarget: "http://localhost/mcp");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Headers.WwwAuthenticate.ToString().ShouldBe(ResourceMetadata);
    }

    [Test]
    public async Task Gateway_WhenRawTargetIsEmpty_ShouldIgnoreTheHeader()
    {
        const string email = "gateway-empty-raw@example.test";
        await TestUsers.ApprovedAsync(email);

        using var response = await PostInitializeAsync(
            "/mcp",
            request =>
            {
                WithHeader(email)(request);
                request.Headers.TryAddWithoutValidation(McpGatewayTestRawTargetStartupFilter.ForceEmptyRawTargetHeader, "1").ShouldBeTrue();
            },
            sendRawTargetHeader: false);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Headers.WwwAuthenticate.ToString().ShouldBe(ResourceMetadata);
    }

    [TestCase("/MCP")]
    [TestCase("/Mcp")]
    [TestCase("/mcp/")]
    [TestCase("/%6Dcp")]
    public async Task Gateway_WhenPathIsNotExactlyMcp_ShouldIgnoreTheHeader(string path)
    {
        const string email = "gateway-path@example.test";
        await TestUsers.ApprovedAsync(email);

        using var response = await PostInitializeAsync(path, WithHeader(email));

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Headers.WwwAuthenticate.ToString().ShouldBe(ResourceMetadata);
    }

    private Task<HttpResponseMessage> CallToolWithRepeatedGatewayHeaderAsync(string tool, string argumentsJson, string bearer)
    {
        var body = $$$"""{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"{{{tool}}}","arguments":{{{argumentsJson}}}}}""";
        return PostMcpAsync(
            "/mcp",
            body,
            request =>
            {
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
                request.Headers.TryAddWithoutValidation(Header, ["imposter-a@example.test", "imposter-b@example.test"]).ShouldBeTrue();
            },
            "/mcp");
    }

    private static string BearerValidationEmail(string headerValue)
    {
        var label = headerValue.Length == 0
            ? "blank"
            : headerValue.Replace("@", "-at-", StringComparison.Ordinal)
                .Replace(",", "-", StringComparison.Ordinal)
                .Replace(";", "-", StringComparison.Ordinal)
                .Replace(" ", "-", StringComparison.Ordinal);
        return $"gw-bearer-{label}@example.test";
    }

    private static Action<HttpRequestMessage> WithHeader(string email)
        => request => request.Headers.TryAddWithoutValidation(Header, email).ShouldBeTrue();

    private Task<HttpResponseMessage> CallToolAsync(string tool, string argumentsJson, string email)
    {
        var body = $$$"""{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"{{{tool}}}","arguments":{{{argumentsJson}}}}}""";
        return PostMcpAsync("/mcp", body, WithHeader(email), "/mcp");
    }

    private Task<HttpResponseMessage> CallToolWithOptionalHeaderAsync(string tool, string argumentsJson, string headerValue, string bearer)
    {
        var body = $$$"""{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"{{{tool}}}","arguments":{{{argumentsJson}}}}}""";
        return PostMcpAsync(
            "/mcp",
            body,
            request =>
            {
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
                request.Headers.TryAddWithoutValidation(Header, headerValue).ShouldBeTrue();
            },
            "/mcp");
    }

    private Task<HttpResponseMessage> PostInitializeAsync(
        string path,
        Action<HttpRequestMessage>? configure = null,
        string? rawTarget = null,
        bool sendRawTargetHeader = true)
    {
        const string initialize = """{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}""";
        return PostMcpAsync(path, initialize, configure, rawTarget ?? path, sendRawTargetHeader);
    }

    private Task<HttpResponseMessage> PostMcpAsync(
        string path,
        string json,
        Action<HttpRequestMessage>? configure,
        string rawTarget,
        bool sendRawTargetHeader = true)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, path)
        {
            Content = new StringContent(json, Encoding.UTF8, "application/json"),
        };
        if (sendRawTargetHeader)
        {
            request.Headers.TryAddWithoutValidation(McpGatewayTestRawTargetStartupFilter.RawTargetHeader, rawTarget).ShouldBeTrue();
        }
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("text/event-stream"));
        configure?.Invoke(request);
        return AnonymousClient.SendAsync(request);
    }

    private static async Task<JsonElement> ToolResultAsync(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        var message = response.Content.Headers.ContentType?.MediaType == "text/event-stream"
            ? body.Split('\n').Select(line => line.TrimEnd('\r')).Last(line => line.StartsWith("data:", StringComparison.Ordinal))["data:".Length..]
            : body;
        using var document = JsonDocument.Parse(message);
        return document.RootElement.GetProperty("result").GetProperty("structuredContent").Clone();
    }

    private Task<Guid> UserIdAsync(string email)
        => UseAsync<Features.Accounts.IUserAccounts, Guid>(async accounts =>
        {
            var user = await accounts.FindAsync((await accounts.SignInAsync(email, email.Split('@')[0], null)).Id);
            return user!.Id;
        });

    private Task<int> UserCountAsync()
        => UseAsync<AppDbContext, int>(db => db.Users.CountAsync());

    private Task<int> TotalGatewayConnectionsAsync()
        => UseAsync<AppDbContext, int>(db => db.AgentConnections.CountAsync(c => c.ClientId == McpGatewayClient.ClientId));

    private async Task<IReadOnlyList<AgentConnectionView>> GatewayConnectionsAsync(string email)
    {
        return (await AllConnectionsAsync(email)).Where(c => c.ClientId == McpGatewayClient.ClientId).ToList();
    }

    private Task<IReadOnlyList<AgentConnectionView>> AllConnectionsAsync(string email)
        => UseAsync<IAgentConnections, IReadOnlyList<AgentConnectionView>>(async connections =>
            await connections.ListAsync(await UserIdAsync(email)));

    private Task<IReadOnlyList<AgentActivity>> ActivityAsync(string email)
        => UseAsync<IAgentActivityLog, IReadOnlyList<AgentActivity>>(async log =>
        {
            var userId = await UserIdAsync(email);
            return (await log.PageAsync(userId, null, null, 50)).Rows;
        });

    private const string OAuthNamedMcpGatewayClientId = "oauth-named-mcp-gateway";

    private Task<Guid> ConnectOAuthNamedMcpGatewayAsync(string email)
        => AgentConnectionsHelper.InScopeAsync(this, async services =>
        {
            var db = services.GetRequiredService<AppDbContext>();
            var now = services.GetRequiredService<TimeProvider>().GetUtcNow();
            if (!await db.OAuthClients.AnyAsync(c => c.ClientId == OAuthNamedMcpGatewayClientId))
            {
                db.OAuthClients.Add(new Features.Agents.OAuth.Data.OAuthClientRow
                {
                    ClientId = OAuthNamedMcpGatewayClientId,
                    ClientName = McpGatewayClient.ClientName,
                    ClientUri = null,
                    RedirectUrisJson = "[]",
                    CreatedAt = now,
                });
                await db.SaveChangesAsync();
            }
            var userId = (await services.GetRequiredService<Features.Accounts.IUserAccounts>()
                .SignInAsync(email, email.Split('@')[0], null)).Id;
            return (await services.GetRequiredService<IAgentConnections>().CreateAsync(userId, OAuthNamedMcpGatewayClientId, "read")).Id;
        });
}