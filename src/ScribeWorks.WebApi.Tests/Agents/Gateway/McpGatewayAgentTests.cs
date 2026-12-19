using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using ScribeWorks.WebApi.Features.Agents.Activity;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Infrastructure.Mcp;
using ScribeWorks.WebApi.Tests.Agents.Mcp;

namespace ScribeWorks.WebApi.Tests.Agents.Gateway;

[TestFixture]
public class McpGatewayAgentTests : McpGatewayAgentFixture
{
    [Test]
    public async Task Gateway_WhenMappedAgentCalls_ShouldActAsItsPerson()
    {
        await TestUsers.ApprovedAsync(MappedEmail);
        var person = ClientFor(MappedEmail);
        await AgentTestRecordings.UploadAsync(person, "Router recording", []);
        using var response = await CallToolAsync(ListRecordingsTool.NAME, "{}", WithAgentHeader(MappedAgent));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var json = await ToolResultAsync(response);
        json.GetProperty("recordings").EnumerateArray().Single(r => r.GetProperty("title").GetString() == "Router recording").GetProperty("title").GetString().ShouldBe("Router recording");
    }

    [Test]
    public async Task Gateway_WhenMappedAgentCalls_ShouldRecordTheAgentNameInActivity()
    {
        await TestUsers.ApprovedAsync(MappedEmail);
        var person = ClientFor(MappedEmail);
        await AgentTestRecordings.UploadAsync(person, "Activity check", []);
        using var response = await CallToolAsync(ListRecordingsTool.NAME, "{}", WithAgentHeader(MappedAgent));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var activity = await ActivityAsync(MappedEmail);
        activity[0].ClientName.ShouldBe(MappedAgent);
    }

    [Test]
    public async Task Gateway_WhenAgentIsNotMapped_Should403()
    {
        await TestUsers.ApprovedAsync(MappedEmail);
        var (_, bearer, _) = await ConnectAsync(MappedEmail);
        using var response = await PostInitializeAsync(
            "/mcp",
            request =>
            {
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
                WithAgentHeader("other-agent")(request);
            });

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Gateway_WhenAgentNameDiffersOnlyInCase_Should403()
    {
        await TestUsers.ApprovedAsync(MappedEmail);
        var (_, bearer, _) = await ConnectAsync(MappedEmail);
        using var response = await PostInitializeAsync(
            "/mcp",
            request =>
            {
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
                WithAgentHeader("Meeting-Router")(request);
            });

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [TestCase("   ")]
    public async Task Gateway_WhenAgentHeaderIsBlankOrRepeated_Should403(string blankAgent)
    {
        await TestUsers.ApprovedAsync(MappedEmail);
        var (_, bearer, _) = await ConnectAsync(MappedEmail);
        using var blank = await PostInitializeAsync(
            "/mcp",
            request =>
            {
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
                WithAgentHeader(blankAgent)(request);
            });
        blank.StatusCode.ShouldBe(HttpStatusCode.Forbidden);

        using var repeated = await PostInitializeAsync(
            "/mcp",
            request =>
            {
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
                request.Headers.TryAddWithoutValidation(AgentHeaderName, [MappedAgent, "second"]).ShouldBeTrue();
            });
        repeated.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Gateway_WhenMappedPersonIsNotApproved_Should403()
    {
        await TestUsers.ApprovedAsync(MappedEmail);
        var (_, bearer, _) = await ConnectAsync(MappedEmail);
        await TestUsers.RejectedAsync(MappedEmail);
        using var response = await PostInitializeAsync(
            "/mcp",
            request =>
            {
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
                WithAgentHeader(MappedAgent)(request);
            });

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Gateway_WhenAgentAccessIsOff_Should403()
    {
        await TestUsers.ApprovedAsync(MappedEmail);
        var (_, bearer, _) = await ConnectAsync(MappedEmail);
        await UseAsync<IAgentAccessSwitch>(s => s.SetAsync(false));
        try
        {
            using var response = await PostInitializeAsync(
                "/mcp",
                request =>
                {
                    request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
                    WithAgentHeader(MappedAgent)(request);
                });

            response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        }
        finally
        {
            await UseAsync<IAgentAccessSwitch>(s => s.SetAsync(true));
        }
    }

    [Test]
    public async Task Gateway_WhenAgentHeaderOnNonExactPath_ShouldIgnoreIt()
    {
        await TestUsers.ApprovedAsync(MappedEmail);

        using var response = await PostInitializeAsync("/Mcp", WithAgentHeader(MappedAgent));

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Headers.WwwAuthenticate.ToString().ShouldBe(ResourceMetadata);
    }

    [Test]
    public async Task Gateway_WhenEmailAndAgentHeadersBothCome_ShouldUseTheEmail()
    {
        const string emailPerson = "gateway-email-wins@example.test";
        await TestUsers.ApprovedAsync(emailPerson);
        await TestUsers.ApprovedAsync(MappedEmail);
        var person = ClientFor(emailPerson);
        await AgentTestRecordings.UploadAsync(person, "Email won", []);
        using var response = await PostInitializeAsync(
            "/mcp",
            request =>
            {
                request.Headers.TryAddWithoutValidation(EmailHeaderName, emailPerson).ShouldBeTrue();
                WithAgentHeader(MappedAgent)(request);
            });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        using var tool = await CallToolAsync(
            ListRecordingsTool.NAME,
            "{}",
            configure: request =>
            {
                request.Headers.TryAddWithoutValidation(EmailHeaderName, emailPerson).ShouldBeTrue();
                WithAgentHeader(MappedAgent)(request);
            });
        tool.StatusCode.ShouldBe(HttpStatusCode.OK);
        var json = await ToolResultAsync(tool);
        json.GetProperty("recordings").EnumerateArray().Single().GetProperty("title").GetString().ShouldBe("Email won");
    }

    [Test]
    public async Task Gateway_WhenEmailHeaderIsUnusableAndAgentIsMapped_ShouldUseTheAgent()
    {
        await TestUsers.ApprovedAsync(MappedEmail);
        var person = ClientFor(MappedEmail);
        await AgentTestRecordings.UploadAsync(person, "Agent fallback", []);
        using var response = await PostInitializeAsync(
            "/mcp",
            request =>
            {
                request.Headers.TryAddWithoutValidation(EmailHeaderName, "not-an-email").ShouldBeTrue();
                WithAgentHeader(MappedAgent)(request);
            });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        using var tool = await CallToolAsync(
            ListRecordingsTool.NAME,
            "{}",
            configure: request =>
            {
                request.Headers.TryAddWithoutValidation(EmailHeaderName, "not-an-email").ShouldBeTrue();
                WithAgentHeader(MappedAgent)(request);
            });
        tool.StatusCode.ShouldBe(HttpStatusCode.OK);
        var json = await ToolResultAsync(tool);
        json.GetProperty("recordings").EnumerateArray().Single().GetProperty("title").GetString().ShouldBe("Agent fallback");
    }

    private static Action<HttpRequestMessage> WithAgentHeader(string agent)
        => request => request.Headers.TryAddWithoutValidation(AgentHeaderName, agent).ShouldBeTrue();

    private Task<HttpResponseMessage> CallToolAsync(string tool, string argumentsJson, Action<HttpRequestMessage>? configure = null)
    {
        var body = $$$"""{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"{{{tool}}}","arguments":{{{argumentsJson}}}}}""";
        return PostMcpAsync("/mcp", body, configure, "/mcp");
    }

    private Task<HttpResponseMessage> PostInitializeAsync(string path, Action<HttpRequestMessage>? configure = null, string? rawTarget = null)
    {
        const string initialize = """{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}""";
        return PostMcpAsync(path, initialize, configure, rawTarget ?? path);
    }

    private Task<HttpResponseMessage> PostMcpAsync(string path, string json, Action<HttpRequestMessage>? configure, string rawTarget)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, path)
        {
            Content = new StringContent(json, Encoding.UTF8, "application/json"),
        };
        request.Headers.TryAddWithoutValidation(McpGatewayTestRawTargetStartupFilter.RawTargetHeader, rawTarget).ShouldBeTrue();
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

    private Task<IReadOnlyList<AgentActivity>> ActivityAsync(string email)
        => UseAsync<IAgentActivityLog, IReadOnlyList<AgentActivity>>(async log =>
            (await log.PageAsync(await UserIdAsync(email), null, null, 50)).Rows);
}

[TestFixture]
public class McpGatewayAgentHeaderOffTests : McpGatewayAgentFixture
{
    protected override bool AgentHeaderSettingEnabled => false;

    [Test]
    public async Task Gateway_WhenAgentHeaderSettingIsOff_ShouldIgnoreTheHeader()
    {
        const string email = "gateway-agent-off@example.test";
        await TestUsers.ApprovedAsync(email);
        var person = ClientFor(email);
        await AgentTestRecordings.UploadAsync(person, "Bearer path", []);
        var (_, bearer, _) = await ConnectAsync(email);

        using var withHeader = await PostInitializeAsync(
            "/mcp",
            request =>
            {
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
                request.Headers.TryAddWithoutValidation(AgentHeaderName, MappedAgent).ShouldBeTrue();
            });
        withHeader.StatusCode.ShouldBe(HttpStatusCode.OK);

        using var noBearer = await PostInitializeAsync(
            "/mcp",
            request => request.Headers.TryAddWithoutValidation(AgentHeaderName, MappedAgent).ShouldBeTrue());
        noBearer.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        noBearer.Headers.WwwAuthenticate.ToString().ShouldBe(McpGatewayAgentFixture.ResourceMetadata);
    }

    private Task<HttpResponseMessage> PostInitializeAsync(string path, Action<HttpRequestMessage>? configure = null)
    {
        const string initialize = """{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}""";
        return PostMcpAsync(path, initialize, configure, path);
    }

    private Task<HttpResponseMessage> PostMcpAsync(string path, string json, Action<HttpRequestMessage>? configure, string rawTarget)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, path)
        {
            Content = new StringContent(json, Encoding.UTF8, "application/json"),
        };
        request.Headers.TryAddWithoutValidation(McpGatewayTestRawTargetStartupFilter.RawTargetHeader, rawTarget).ShouldBeTrue();
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("text/event-stream"));
        configure?.Invoke(request);
        return AnonymousClient.SendAsync(request);
    }
}
