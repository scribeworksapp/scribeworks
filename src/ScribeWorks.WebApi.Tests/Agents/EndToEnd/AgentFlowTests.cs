using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Agents.EndToEnd;

// An agent's life from the /mcp URL to revoke, in process and through HTTP only (C1-C4, S9-S16). Each person is new, so the
// tests share one host.
[TestFixture]
[CancelAfter(120000)]
public class AgentFlowTests : AgentFlowFixture
{
    private const string PHRASE = "the budget is approved";
    private const string METADATA_PREFIX = "Bearer resource_metadata=\"";

    [Test]
    public async Task AgentFlow_FromUrlToRevoke_ShouldWork()
    {
        const string email = "flow-mira@example.test";
        await TestUsers.ApprovedAsync(email);

        // 1. Only the URL: a 401 points at the metadata, which points at the endpoints.
        var (status, challenge, _) = await InitializeAsync(null);
        status.ShouldBe(HttpStatusCode.Unauthorized);
        challenge.ShouldStartWith(METADATA_PREFIX);
        var metadataUrl = challenge[METADATA_PREFIX.Length..].Split('"')[0];
        metadataUrl.ShouldBe($"{PUBLIC}/.well-known/oauth-protected-resource/mcp");
        using var anonymous = Anonymous();
        var resource = await Json(await anonymous.GetAsync(metadataUrl));
        resource["resource"]!.GetValue<string>().ShouldBe($"{PUBLIC}/mcp");
        var server = await Json(await anonymous.GetAsync($"{resource["authorization_servers"]![0]!.GetValue<string>()}/.well-known/oauth-authorization-server"));
        server["registration_endpoint"]!.GetValue<string>().ShouldBe($"{PUBLIC}/oauth/register");
        server["authorization_endpoint"]!.GetValue<string>().ShouldBe($"{PUBLIC}/oauth/authorize");
        server["token_endpoint"]!.GetValue<string>().ShouldBe($"{PUBLIC}/oauth/token");

        // 2-5. Register, authorize, consent, token.
        var tokens = await ConnectAsync(email);
        tokens.Scope.ShouldBe("read rename");

        // 6. Every tool, as the agent.
        var person = ClientFor(email);
        var id = await UploadAsync(person, "Weekly team sync", [Line(4, "Morning everyone."), Line(600, $"Good news: {PHRASE}."), Line(1000, "Any blockers?"), Line(1600, "Thanks all.")]);
        await using var mcp = await McpAsync(tokens.Access);
        var tools = await mcp.ListToolsAsync();
        var listed = new JsonArray(tools.OrderBy(t => t.Name, StringComparer.Ordinal)
            .Select(t => (JsonNode?)new JsonObject { ["name"] = t.Name, ["description"] = t.Description, ["inputSchema"] = JsonNode.Parse(t.JsonSchema.GetRawText()) })
            .ToArray());
        var indented = new JsonSerializerOptions { WriteIndented = true };
        listed.ToJsonString(indented).ShouldBe(Golden.Load("mcp/tools-list.json").ToJsonString(indented));

        var (listError, list) = await CallAsync(mcp, "list_recordings");
        listError.ShouldBeFalse();
        // The golden has a next page; this person has one page, so nextCursor is null and only the recording's keys are compared.
        var goldenKeys = Golden.Load("mcp/list-recordings.json")["recordings"]![0]!.AsObject().Select(p => p.Key).Order().ToArray();
        list.GetProperty("recordings")[0].EnumerateObject().Select(p => p.Name).Order().ToArray().ShouldBe(goldenKeys);
        list.GetProperty("nextCursor").ValueKind.ShouldBe(JsonValueKind.Null);
        list.GetProperty("recordings").EnumerateArray().Select(r => r.GetProperty("id").GetGuid()).ShouldBe([id]);

        var (searchError, search) = await CallAsync(mcp, "search_recordings", new { query = "budget approved" });
        searchError.ShouldBeFalse();
        var hit = search.GetProperty("hits").EnumerateArray().Single(h => h.GetProperty("match").GetString() == "transcript");
        hit.GetProperty("recording").GetProperty("id").GetGuid().ShouldBe(id);
        hit.GetProperty("line").GetProperty("startMs").GetInt32().ShouldBe(600000);
        hit.GetProperty("line").GetProperty("url").GetString().ShouldBe($"{PUBLIC}/recordings/{id}?t=600");

        var (_, first) = await CallAsync(mcp, "get_transcript", new { recording = id, from = hit.GetProperty("line").GetProperty("at").GetString() });
        ContractShape.AssertMatches(JsonNode.Parse(first.GetRawText())!, "mcp/get-transcript.json");
        first.GetProperty("lines").EnumerateArray().Select(l => l.GetProperty("startMs").GetInt32()).ShouldBe([600000, 1000000]);
        var cursor = first.GetProperty("nextCursor").GetString();
        cursor.ShouldNotBeNullOrEmpty();
        var (_, next) = await CallAsync(mcp, "get_transcript", new { recording = id, cursor });
        next.GetProperty("lines").EnumerateArray().Select(l => l.GetProperty("startMs").GetInt32()).ShouldBe([1600000]);
        next.GetProperty("nextCursor").ValueKind.ShouldBe(JsonValueKind.Null);

        var (_, recording) = await CallAsync(mcp, "get_recording", new { recording = id });
        // An uploaded recording has no transcribedAt, which the golden fills in, so only the keys are compared.
        recording.EnumerateObject().Select(p => p.Name).Order().ToArray()
            .ShouldBe(Golden.Load("mcp/get-recording.json").AsObject().Select(p => p.Key).Order().ToArray());
        recording.GetProperty("title").GetString().ShouldBe("Weekly team sync");
        recording.GetProperty("pages").GetInt32().ShouldBe(2);

        var (renameError, renamed) = await CallAsync(mcp, "rename_recording", new { recording = id, title = "Weekly team sync (budget)" });
        renameError.ShouldBeFalse();
        ContractShape.AssertMatches(JsonNode.Parse(renamed.GetRawText())!, "mcp/rename-recording.json");
        (await Json(await person.GetAsync($"/api/recordings/{id}")))["title"]!.GetValue<string>().ShouldBe("Weekly team sync (budget)");

        // Every call is in the person's own activity log.
        var activity = await Json(await person.GetAsync("/api/agents/activity"));
        var rows = activity["rows"]!.AsArray();
        // The golden has a next page; this log fits one page, so only the row's keys are compared.
        rows[0]!.AsObject().Select(p => p.Key).Order().ToArray()
            .ShouldBe(Golden.Load("agents/activity-page.json")["rows"]![0]!.AsObject().Select(p => p.Key).Order().ToArray());
        activity["nextCursor"].ShouldBeNull();
        rows.Select(r => r!["tool"]!.GetValue<string>()).Distinct().Order().ShouldBe(["get_recording", "get_transcript", "list_recordings", "rename_recording", "search_recordings"]);
        rows.Count.ShouldBe(6, "one row per tool call, get_transcript twice");
        rows.ShouldAllBe(r => r!["result"]!.GetValue<string>() == "ok" && r["agentName"]!.GetValue<string>() == "Claude");
    }

    [Test]
    public async Task AgentFlow_WhenConsentIsOpened_ShouldFollowWhoIsSignedIn()
    {
        const string approved = "flow-approved@example.test";
        await TestUsers.ApprovedAsync(approved);
        var pending = await TestUsers.PendingAsync("flow-pending@example.test");
        var (_, requestId) = await RegisterAndAuthorizeAsync();
        var url = $"/api/oauth/consent/{Uri.EscapeDataString(requestId)}";

        using (var signedOut = Browser())
        {
            var view = await Json(await signedOut.GetAsync(url));
            ContractShape.AssertMatches(view, "agents/consent-sign-in.json");
            view["state"]!.GetValue<string>().ShouldBe("signIn");
        }

        using (var waiting = Browser(pending))
        {
            var view = await Json(await waiting.GetAsync(url));
            view["state"]!.GetValue<string>().ShouldBe("waiting");
            ParamOf(view["deniedUrl"]!.GetValue<string>(), "error").ShouldBe("access_denied");
            (await waiting.PostAsJsonAsync(url, new { allow = true, rename = true })).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        }

        using var ready = Browser(approved);
        var readyView = await Json(await ready.GetAsync(url));
        ContractShape.AssertMatches(readyView, "agents/consent-ready.json");
        readyView["state"]!.GetValue<string>().ShouldBe("ready");
        readyView["renameRequested"]!.GetValue<bool>().ShouldBeTrue();
        var allow = await ready.PostAsJsonAsync(url, new { allow = true, rename = true });
        allow.StatusCode.ShouldBe(HttpStatusCode.OK);
        ParamOf((await Json(allow))["redirectUrl"]!.GetValue<string>(), "code").ShouldNotBeEmpty();
        (await Json(await ready.GetAsync(url)))["state"]!.GetValue<string>().ShouldBe("gone");
    }

    [Test]
    public async Task AgentFlow_WhenAnotherPersonOwnsTheRecording_ShouldFindNothing()
    {
        const string me = "flow-iso-me@example.test";
        const string them = "flow-iso-them@example.test";
        var tokens = await ConnectAsync(me);
        var mine = ClientFor(me);
        var theirs = ClientFor(await TestUsers.ApprovedAsync(them));
        var own = await UploadAsync(mine, "My notes", [Line(4, $"I said {PHRASE}.")]);
        var theirId = await UploadAsync(theirs, "Their secrets", [Line(4, $"They said {PHRASE}.")]);
        var sharedId = await UploadAsync(theirs, "Shared with me", [Line(4, $"Shared: {PHRASE}.")]);
        (await ShareAsync(theirs, sharedId, await UserIdOfAsync(theirs, me))).EnsureSuccessStatusCode();
        (await OpenAsViewerAsync(mine, sharedId)).EnsureSuccessStatusCode();
        await using var mcp = await McpAsync(tokens.Access);

        foreach (var foreign in new[] { theirId, sharedId, Guid.NewGuid() })
        {
            foreach (var call in new (string Tool, object Args)[]
            {
                ("get_recording", new { recording = foreign }),
                ("get_transcript", new { recording = foreign }),
                ("rename_recording", new { recording = foreign, title = "Mine now" }),
            })
            {
                var (isError, message) = await CallAsync(mcp, call.Tool, call.Args);

                isError.ShouldBeTrue(call.Tool);
                message.GetString().ShouldBe(NO_RECORDING, call.Tool);
            }
        }

        var (_, search) = await CallAsync(mcp, "search_recordings", new { query = "budget" });
        search.GetProperty("hits").EnumerateArray().Select(h => h.GetProperty("recording").GetProperty("id").GetGuid()).Distinct().ShouldBe([own]);
        var (_, list) = await CallAsync(mcp, "list_recordings");
        list.GetProperty("recordings").EnumerateArray().Select(r => r.GetProperty("id").GetGuid()).ShouldBe([own]);
        (await Json(await theirs.GetAsync($"/api/recordings/{theirId}")))["title"]!.GetValue<string>().ShouldBe("Their secrets");
        (await Json(await theirs.GetAsync($"/api/recordings/{sharedId}")))["title"]!.GetValue<string>().ShouldBe("Shared with me");
    }

    [Test]
    public async Task AgentFlow_WhenTheAccessTokenExpires_ShouldRefreshAndRotate()
    {
        var tokens = await ConnectAsync("flow-refresh@example.test");
        (await InitializeAsync(tokens.Access)).Status.ShouldBe(HttpStatusCode.OK);

        Clock.Advance(TimeSpan.FromMinutes(61));

        (await InitializeAsync(tokens.Access)).Status.ShouldBe(HttpStatusCode.Unauthorized);
        var refreshed = await RefreshAsync(tokens);
        refreshed.Scope.ShouldBe("read rename");
        refreshed.Access.ShouldNotBe(tokens.Access);
        refreshed.Refresh.ShouldNotBe(tokens.Refresh);
        (await InitializeAsync(refreshed.Access)).Status.ShouldBe(HttpStatusCode.OK);
        await using var mcp = await McpAsync(refreshed.Access);
        (await CallAsync(mcp, "list_recordings")).IsError.ShouldBeFalse();
    }

    [Test]
    public async Task AgentFlow_WhenConnectedAgainReadOnly_ShouldKeepOneRowAndRefuseRename()
    {
        const string email = "flow-readonly@example.test";
        var first = await ConnectAsync(email);
        var person = ClientFor(email);
        var id = await UploadAsync(person, "Keep this name", [Line(4, "words")]);

        var second = await ConnectAsync(email, rename: false);

        second.Scope.ShouldBe("read");
        var agents = (await Json(await person.GetAsync("/api/agents")))["agents"]!.AsArray();
        agents.Count.ShouldBe(1, "D19: the same agent is listed once");
        agents[0]!["canRename"]!.GetValue<bool>().ShouldBeFalse();
        (await InitializeAsync(first.Access)).Status.ShouldBe(HttpStatusCode.Unauthorized);
        await using var mcp = await McpAsync(second.Access);
        var (isError, message) = await CallAsync(mcp, "rename_recording", new { recording = id, title = "Changed" });
        isError.ShouldBeTrue();
        message.GetString().ShouldBe("This agent can read but not rename. Reconnect it with Rename ticked to allow it.");
        (await Json(await person.GetAsync($"/api/recordings/{id}")))["title"]!.GetValue<string>().ShouldBe("Keep this name");
        (await CallAsync(mcp, "get_recording", new { recording = id })).IsError.ShouldBeFalse();
        var rows = (await Json(await person.GetAsync("/api/agents/activity")))["rows"]!.AsArray();
        rows.Select(r => r!["result"]!.GetValue<string>()).ShouldContain("notAllowed");
    }

    [Test]
    public async Task AgentFlow_WhenTheAdminSwitchIsOff_ShouldRefuseEverythingAndResumeWhenOn()
    {
        const string email = "flow-switch@example.test";
        var tokens = await ConnectAsync(email);

        (await Client.PutAsJsonAsync("/api/admin/agents", new { enabled = false })).StatusCode.ShouldBe(HttpStatusCode.OK);
        try
        {
            var (status, _, body) = await InitializeAsync(tokens.Access);
            status.ShouldBe(HttpStatusCode.Forbidden);
            body!["error"]!.GetValue<string>().ShouldBe("agents_off");
            var (_, requestId) = await RegisterAndAuthorizeAsync();
            using var browser = Browser(email);
            var consent = await Json(await browser.GetAsync($"/api/oauth/consent/{Uri.EscapeDataString(requestId)}"));
            consent["state"]!.GetValue<string>().ShouldBe("agentsOff");
            (await ClientFor(email).GetAsync("/api/agents")).StatusCode.ShouldBe(HttpStatusCode.OK);
        }
        finally
        {
            (await Client.PutAsJsonAsync("/api/admin/agents", new { enabled = true })).StatusCode.ShouldBe(HttpStatusCode.OK);
        }

        (await InitializeAsync(tokens.Access)).Status.ShouldBe(HttpStatusCode.OK);
        await using var mcp = await McpAsync(tokens.Access);
        (await CallAsync(mcp, "list_recordings")).IsError.ShouldBeFalse();
    }

    [Test]
    public async Task AgentFlow_WhenRevokedOrRejected_Should401TheNextCall()
    {
        const string email = "flow-revoke@example.test";
        var claude = await ConnectAsync(email);
        var cursor = await ConnectAsync(email, name: "Cursor");
        var person = ClientFor(email);
        var agents = (await Json(await person.GetAsync("/api/agents")))["agents"]!.AsArray();
        agents.Count.ShouldBe(2);
        var claudeId = agents.Single(a => a!["name"]!.GetValue<string>() == "Claude")!["id"]!.GetValue<Guid>();
        (await InitializeAsync(claude.Access)).Status.ShouldBe(HttpStatusCode.OK);

        (await person.DeleteAsync($"/api/agents/{claudeId}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await InitializeAsync(claude.Access)).Status.ShouldBe(HttpStatusCode.Unauthorized);
        (await InitializeAsync(cursor.Access)).Status.ShouldBe(HttpStatusCode.OK);
        var userId = await UserIdOfAsync(Client, email);
        (await Client.PostAsync($"/api/admin/people/{userId}/reject", null)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await InitializeAsync(cursor.Access)).Status.ShouldBe(HttpStatusCode.Unauthorized);
    }
}
