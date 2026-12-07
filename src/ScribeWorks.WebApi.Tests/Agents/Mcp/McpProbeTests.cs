using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Activity;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Infrastructure.Mcp;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Agents.Mcp;

// What the call filters and the bearer do around a tool, driven through probe tools so no real tool's fake body is involved.
[TestFixture]
[CancelAfter(60000)]
public class McpProbeTests : McpProbeFixture
{
    [Test]
    public async Task ToolCall_ShouldWriteOneActivityRowWithResult()
    {
        const string email = "activity@example.test";
        await using var agent = await McpTestClient.ForAgentAsync(this, email, "read");

        await agent.CallToolAsync("probe_act", new { kind = "ok" });
        await agent.CallToolAsync("probe_act", new { kind = "not_found" });
        await agent.CallToolAsync("probe_act", new { kind = "bad_request" });

        var rows = (await ActivityOfAsync(email)).OrderBy(row => row.At).ThenBy(row => row.Result).ToList();
        rows.Count.ShouldBe(3, "one row per call, none for initialize or tools/list");
        rows.Select(row => row.Result).Order().ShouldBe([AgentActivityResult.Ok, AgentActivityResult.NotFound, AgentActivityResult.Failed]);
        rows.ShouldAllBe(row => row.Tool == "probe_act" && row.Target == "Weekly team sync" && row.ClientName == "Claude" && row.ConnectionId == agent.ConnectionId);
    }

    [Test]
    public async Task ToolCall_ShouldTouchLastUsed()
    {
        const string email = "touched@example.test";
        await using var agent = await McpTestClient.ForAgentAsync(this, email, "read");
        Clock.Advance(TimeSpan.FromMinutes(5));

        await agent.CallToolAsync("probe_act", new { kind = "ok" });

        var connection = (await AgentConnectionsHelper.ListConnectionsAsync(this, email)).Single(c => c.Id == agent.ConnectionId);
        connection.LastUsedAt.ShouldNotBeNull();
        connection.LastUsedAt.Value.ShouldBe(Clock.GetUtcNow());
    }

    [Test]
    public async Task Tools_ShouldRunAsTheAgentsPerson()
    {
        const string email = "person@example.test";
        await using var agent = await McpTestClient.ForAgentAsync(this, email, "read rename");
        var connection = (await AgentConnectionsHelper.ListConnectionsAsync(this, email)).Single();
        // The person's real id, not a value read back from the claim under test.
        var personId = await AgentConnectionsHelper.InScopeAsync(this,
            async services => (await services.GetRequiredService<IUserAccounts>().SignInAsync(email, email.Split('@')[0], null)).Id);

        var (isError, json) = await agent.CallToolAsync("probe_whoami");

        isError.ShouldBeFalse();
        json.GetProperty("userId").GetGuid().ShouldBe(personId);
        json.GetProperty("agentUserId").GetGuid().ShouldBe(personId);
        json.GetProperty("connectionId").GetGuid().ShouldBe(connection.Id);
        json.GetProperty("clientName").GetString().ShouldBe("Claude");
        json.GetProperty("canRename").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task Tools_WithReadOnlyScope_ShouldSeeCanRenameFalse()
    {
        await using var agent = await McpTestClient.ForAgentAsync(this, "readonly@example.test", "read");

        var (_, json) = await agent.CallToolAsync("probe_whoami");

        json.GetProperty("canRename").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task RenameRecording_WithReadOnlyScope_ShouldReturnNotAllowedError()
    {
        const string email = "reader@example.test";
        await using var agent = await McpTestClient.ForAgentAsync(this, email, "read");

        var (isError, json) = await agent.CallToolAsync("rename_recording", new { recording = Guid.NewGuid().ToString(), title = "New title" });

        isError.ShouldBeTrue();
        json.GetString().ShouldBe(Golden.Load("mcp/error-not-allowed.json")["message"]!.GetValue<string>());
        var row = (await ActivityOfAsync(email)).Single();
        row.Tool.ShouldBe("rename_recording");
        row.Result.ShouldBe(AgentActivityResult.NotAllowed);
    }

    [Test]
    public async Task RenameRecording_WhenReadOnlyAgentIsRefused_ShouldShowTheOwnRecording()
    {
        const string email = "reader-own@example.test";
        var recordingId = await AgentTestRecordings.UploadAsync(ClientFor(await TestUsers.ApprovedAsync(email)), "Weekly sync", [new SegmentInput(0, 1000, "Hello.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, email, "read");

        var (isError, _) = await agent.CallToolAsync("rename_recording", new { recording = recordingId.ToString(), title = "New title" });

        isError.ShouldBeTrue();
        var row = (await ActivityOfAsync(email)).Single();
        row.Result.ShouldBe(AgentActivityResult.NotAllowed);
        row.RecordingId.ShouldBe(recordingId);
        row.Target.ShouldBe("Weekly sync");
    }

    [Test]
    public async Task RenameRecording_WhenRecordingIsAnotherPersonsOrUnknown_ShouldLeaveTheTargetEmpty()
    {
        const string email = "reader-stranger@example.test";
        var theirs = await AgentTestRecordings.UploadAsync(ClientFor(await TestUsers.ApprovedAsync("reader-owner@example.test")), "Their secret", [new SegmentInput(0, 1000, "Hello.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, email, "read");

        foreach (var recording in new[] { theirs.ToString(), Guid.NewGuid().ToString(), "not-an-id" })
        {
            var (isError, json) = await agent.CallToolAsync("rename_recording", new { recording, title = "New title" });

            isError.ShouldBeTrue();
            json.GetString().ShouldBe(McpToolErrors.NOT_ALLOWED_TO_RENAME);
        }

        var rows = await ActivityOfAsync(email);
        rows.Count.ShouldBe(3);
        rows.ShouldAllBe(row => row.Result == AgentActivityResult.NotAllowed && row.RecordingId == null && row.Target == "");
    }

    [Test]
    public async Task ToolError_WhenRecordingMissing_ShouldBeTheNotFoundSentence()
    {
        await using var agent = await McpTestClient.ForAgentAsync(this, "missing@example.test", "read");

        var (isError, json) = await agent.CallToolAsync("probe_act", new { kind = "not_found" });

        isError.ShouldBeTrue();
        json.GetString().ShouldBe(Golden.Load("mcp/error-not-found.json")["message"]!.GetValue<string>());
        McpToolErrors.NO_RECORDING.ShouldBe(json.GetString());
    }
}
