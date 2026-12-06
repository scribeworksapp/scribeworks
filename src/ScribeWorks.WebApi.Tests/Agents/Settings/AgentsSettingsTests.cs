using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Agents.Activity;
using ScribeWorks.WebApi.Features.Agents.OAuth.Stores;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Agents.Settings;

[TestFixture]
public class AgentsSettingsTests : Data.AgentsDataFixture
{
    private const string ACTIVITY_URL = "/api/agents/activity";

    [Test]
    public async Task GetAgents_ShouldListOnlyMyLiveConnections()
    {
        const string ME = "list-me@example.test";
        var revoked = await ConnectAsync(ME, site: "old.example.com");
        var live = await ConnectAsync(ME, site: "claude.ai");
        await ConnectAsync("list-other@example.test");
        using var me = ClientFor(ME);
        (await me.DeleteAsync($"/api/agents/{revoked.ConnectionId}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var page = await JsonOf(await me.GetAsync("/api/agents"));

        page["agents"]!.AsArray().Select(a => a!["id"]!.GetValue<Guid>()).ShouldBe([live.ConnectionId]);
        page["mcpUrl"]!.GetValue<string>().ShouldEndWith("/mcp");
        page["canSwitch"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task GetAgents_WhenRefreshExpired_ShouldSayExpired()
    {
        const string ME = "expired@example.test";
        await ConnectAsync(ME);
        Clock.Advance(TimeSpan.FromDays(31));
        using var me = ClientFor(ME);

        var page = await JsonOf(await me.GetAsync("/api/agents"));

        page["agents"]![0]!["status"]!.GetValue<string>().ShouldBe("expired");
    }

    [Test]
    public async Task GetAgents_SummaryLabel_ShouldNameLastUsed()
    {
        const string ME = "summary@example.test";
        var first = await ConnectAsync(ME, site: "claude.ai");
        Clock.Advance(TimeSpan.FromSeconds(1));
        var second = await AgentConnectionsHelper.ConnectAsync(this, ME, "Cursor", "cursor.com", "read");
        using var me = ClientFor(ME);
        (await JsonOf(await me.GetAsync("/api/agents")))["summaryLabel"]!.GetValue<string>().ShouldBe("Not used yet");
        await TouchAsync(first.ConnectionId);
        Clock.Advance(TimeSpan.FromMinutes(5));
        await TouchAsync(second.ConnectionId);

        var page = await JsonOf(await me.GetAsync("/api/agents"));

        page["summaryLabel"]!.GetValue<string>().ShouldBe("Cursor used today 03:09");
        page["agents"]!.AsArray().Select(a => a!["lastUsedLabel"]!.GetValue<string>()).ShouldBe(["Today 03:09", "Today 03:04"]);
    }

    [Test]
    public async Task GetAgents_WhenNoAgentIsConnected_ShouldHaveNullSummaryLabel()
    {
        using var me = ClientFor(await TestUsers.ApprovedAsync("summary-none@example.test"));

        var page = await JsonOf(await me.GetAsync("/api/agents"));

        page["agents"]!.AsArray().ShouldBeEmpty();
        page["summaryLabel"].ShouldBeNull();
    }

    [Test]
    public async Task AgentsPage_RealData_ShouldMatchGolden()
    {
        const string ME = "golden@example.test";
        await AgentConnectionsHelper.ConnectAsync(this, ME, "Cursor", "cursor.com", "read");
        Clock.Advance(TimeSpan.FromDays(31));
        var claude = await AgentConnectionsHelper.ConnectAsync(this, ME, "Claude", "claude.ai", "read rename");
        await TouchAsync(claude.ConnectionId);
        using var me = ClientFor(await TestUsers.AdminAsync("golden-admin@example.test"));
        using var mine = ClientFor(ME);

        var page = await JsonOf(await mine.GetAsync("/api/agents"));

        ContractShape.AssertMatches(page, "agents/agents-page.json");
        var agents = page["agents"]!.AsArray();
        agents.Select(a => a!["name"]!.GetValue<string>()).ShouldBe(["Claude", "Cursor"]);
        agents.Select(a => a!["status"]!.GetValue<string>()).ShouldBe(["active", "expired"]);
        agents.Select(a => a!["canRename"]!.GetValue<bool>()).ShouldBe([true, false]);
        agents[1]!["lastUsedLabel"]!.GetValue<string>().ShouldBe("Not used yet");
        agents[1]!["connectedLabel"]!.GetValue<string>().ShouldBe("Fri 2 Jan");
        var admin = await JsonOf(await me.GetAsync("/api/agents"));
        admin["canSwitch"]!.GetValue<bool>().ShouldBeTrue();
        ContractShape.AssertMatches(admin, "agents/agents-page-empty.json");
    }

    [Test]
    public async Task Revoke_ShouldStopTheToken()
    {
        const string ME = "revoke@example.test";
        var connection = await ConnectAsync(ME);
        var resource = await ResourceAsync();
        using var me = ClientFor(ME);

        var response = await me.DeleteAsync($"/api/agents/{connection.ConnectionId}");

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync(connection.AccessToken, resource))).ShouldBeNull();
        (await JsonOf(await me.GetAsync("/api/agents")))["agents"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task Revoke_ShouldStopTheTokenOnAnMcpCall()
    {
        const string ME = "revoke-mcp@example.test";
        await using var agent = await Mcp.McpTestClient.ForAgentAsync(this, ME, "read");
        (await agent.CallToolAsync("list_recordings")).IsError.ShouldBeFalse();
        using var me = ClientFor(ME);

        (await me.DeleteAsync($"/api/agents/{agent.ConnectionId}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var refused = await Should.ThrowAsync<HttpRequestException>(() => agent.CallToolAsync("list_recordings"));
        refused.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Revoke_OtherPersonsConnection_Should404()
    {
        var theirs = await ConnectAsync("revoke-theirs@example.test");
        var resource = await ResourceAsync();
        using var me = ClientFor(await TestUsers.ApprovedAsync("revoke-mine@example.test"));

        var response = await me.DeleteAsync($"/api/agents/{theirs.ConnectionId}");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await JsonOf(response))["error"]!.GetValue<string>().ShouldBe("not_found");
        (await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync(theirs.AccessToken, resource))).ShouldNotBeNull();
    }

    [Test]
    public async Task AdminSwitch_Off_ShouldRefuseMcp()
    {
        const string ME = "switch@example.test";
        await using var agent = await Mcp.McpTestClient.ForAgentAsync(this, ME, "read");
        var connectionId = agent.ConnectionId;
        var resource = await ResourceAsync();
        (await agent.Client.ListToolsAsync()).ShouldNotBeEmpty();

        var off = await Client.PutAsJsonAsync("/api/admin/agents", new { enabled = false });

        off.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await JsonOf(off))["enabled"]!.GetValue<bool>().ShouldBeFalse();
        (await UseAsync<IAgentAccessSwitch, bool>(s => s.IsOnAsync())).ShouldBeFalse();
        var refused = await Should.ThrowAsync<HttpRequestException>(() => agent.Client.ListToolsAsync().AsTask());
        refused.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        using var me = ClientFor(ME);
        var mine = await JsonOf(await me.GetAsync("/api/agents"));
        mine["enabled"]!.GetValue<bool>().ShouldBeFalse();
        mine["agents"]!.AsArray().Select(a => a!["id"]!.GetValue<Guid>()).ShouldBe([connectionId]);

        var on = await Client.PutAsJsonAsync("/api/admin/agents", new { enabled = true });

        (await JsonOf(on))["enabled"]!.GetValue<bool>().ShouldBeTrue();
        (await UseAsync<IAgentAccessSwitch, bool>(s => s.IsOnAsync())).ShouldBeTrue();
        (await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync(agent.AccessToken, resource))).ShouldNotBeNull();
        (await agent.Client.ListToolsAsync()).ShouldNotBeEmpty();
    }

    [Test]
    public async Task AdminSwitch_WhenNotAdmin_Should403()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("switch-member@example.test"));

        var response = await member.PutAsJsonAsync("/api/admin/agents", new { enabled = false });

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Reject_ShouldRevokeThatPersonsConnections()
    {
        const string THEM = "reject-them@example.test";
        var theirs = await ConnectAsync(THEM);
        var other = await ConnectAsync("reject-other@example.test");
        var resource = await ResourceAsync();
        var id = await UserIdAsync(THEM);

        var response = await Client.PostAsync($"/api/admin/people/{id}/reject", null);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync(theirs.AccessToken, resource))).ShouldBeNull();
        (await AgentConnectionsHelper.ListConnectionsAsync(this, THEM)).ShouldBeEmpty();
        (await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync(other.AccessToken, resource))).ShouldNotBeNull();
    }

    [Test]
    public async Task Activity_ShouldPageNewestFirstAndFilterByAgent()
    {
        const string ME = "activity-page@example.test";
        var claude = await AgentConnectionsHelper.ConnectAsync(this, ME, "Claude", "claude.ai", "read rename");
        var cursor = await AgentConnectionsHelper.ConnectAsync(this, ME, "Cursor", "cursor.com", "read");
        var userId = await UserIdAsync(ME);
        var recording = Guid.NewGuid();
        for (var i = 0; i < 51; i++)
        {
            await RecordAsync(userId, claude.ConnectionId, "Claude", $"tool_{i:00}", i == 0 ? recording : null, AgentActivityResult.Ok);
            Clock.Advance(TimeSpan.FromSeconds(1));
        }
        await RecordAsync(userId, cursor.ConnectionId, "Cursor", "rename_recording", null, AgentActivityResult.NotAllowed);
        using var me = ClientFor(ME);

        var first = await JsonOf(await me.GetAsync(ACTIVITY_URL));
        var second = await JsonOf(await me.GetAsync($"{ACTIVITY_URL}?before={Uri.EscapeDataString(first["nextCursor"]!.GetValue<string>())}"));
        var onlyClaude = await JsonOf(await me.GetAsync($"{ACTIVITY_URL}?agent={claude.ConnectionId}"));

        ContractShape.AssertMatches(first, "agents/activity-page.json");
        first["rows"]!.AsArray().Count.ShouldBe(50);
        first["rows"]![0]!["tool"]!.GetValue<string>().ShouldBe("rename_recording");
        first["rows"]![0]!["resultLabel"]!.GetValue<string>().ShouldBe("Not allowed");
        first["rows"]![0]!["whenLabel"]!.GetValue<string>().ShouldBe("Today 03:04");
        first["agents"]!.AsArray().Select(a => a!["name"]!.GetValue<string>()).ShouldBe(["Claude", "Cursor"]);
        second["rows"]!.AsArray().Count.ShouldBe(2);
        second["rows"]![1]!["recordingUrl"]!.GetValue<string>().ShouldBe($"/recordings/{recording}");
        second["nextCursor"].ShouldBeNull();
        onlyClaude["rows"]!.AsArray().Select(r => r!["agentName"]!.GetValue<string>()).Distinct().ShouldBe(["Claude"]);
    }

    [Test]
    public async Task Activity_ShouldShowOnlyMine()
    {
        var mine = await ConnectAsync("activity-mine@example.test");
        var theirs = await ConnectAsync("activity-theirs@example.test");
        await RecordAsync(await UserIdAsync("activity-mine@example.test"), mine.ConnectionId, "Claude", "list_recordings", null, AgentActivityResult.Ok);
        await RecordAsync(await UserIdAsync("activity-theirs@example.test"), theirs.ConnectionId, "Claude", "get_recording", null, AgentActivityResult.Ok);
        using var me = ClientFor("activity-mine@example.test");

        var page = await JsonOf(await me.GetAsync(ACTIVITY_URL));
        var theirFilter = await JsonOf(await me.GetAsync($"{ACTIVITY_URL}?agent={theirs.ConnectionId}"));

        page["rows"]!.AsArray().Select(r => r!["tool"]!.GetValue<string>()).ShouldBe(["list_recordings"]);
        page["agents"]!.AsArray().Select(a => a!["id"]!.GetValue<Guid>()).ShouldBe([mine.ConnectionId]);
        theirFilter["rows"]!.AsArray().ShouldBeEmpty();
    }

    private static async Task<JsonNode> JsonOf(HttpResponseMessage response) => (await response.Content.ReadFromJsonAsync<JsonNode>())!;

    private Task TouchAsync(Guid connectionId) => UseAsync<IAgentTokens>(t => t.TouchAsync(connectionId));

    private Task<Guid> UserIdAsync(string email)
        => UseAsync<Features.Accounts.IUserAccounts, Guid>(async accounts => (await accounts.SignInAsync(email, "x", null)).Id);

    private Task RecordAsync(Guid userId, Guid connectionId, string client, string tool, Guid? recording, AgentActivityResult result)
        => UseAsync<IAgentActivityLog>(l => l.RecordAsync(new AgentActivityEntry(userId, connectionId, client, tool, recording, "target", result)));
}
