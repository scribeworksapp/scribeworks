using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Agents.Tools;

namespace ScribeWorks.WebApi.Tests.Agents.Tools;

// D28: a recording shared with the agent's person is not theirs, so the tools answer as for an unknown id and open nothing.
[TestFixture]
[CancelAfter(60000)]
public class SharedRecordingToolsTests : ToolsFixture
{
    [Test]
    public async Task Tools_WhenRecordingIsSharedWithThePerson_ShouldSayNoRecording()
    {
        const string email = "shared-viewer@example.test";
        var (person, agent) = await PersonWithAgentAsync(email);
        await using var _ = agent;
        var owner = ClientFor(await TestUsers.ApprovedAsync("shared-owner@example.test"));
        var named = await UploadAsync(owner, "Shared by name", [Line(4, "words")]);
        var linked = await UploadAsync(owner, "Shared by link", [Line(4, "words")]);
        (await ShareAsync(owner, named, await UserIdOfAsync(owner, email))).EnsureSuccessStatusCode();
        (await SetLinkScopeAsync(owner, linked, "server")).EnsureSuccessStatusCode();
        (await OpenAsViewerAsync(person, named)).EnsureSuccessStatusCode();
        var own = await UploadAsync(person, "Mine", [Line(4, "words")]);
        var visitBefore = await OpenedLabelAsync(owner, named);

        foreach (var id in new[] { named, linked })
        {
            foreach (var call in new (string Tool, object Args)[]
            {
                (GetRecordingTool.NAME, new { recording = id }),
                (GetTranscriptTool.NAME, new { recording = id }),
                (GetAudioLinkTool.NAME, new { recording = id }),
                (RenameRecordingTool.NAME, new { recording = id, title = "Mine now" }),
            })
            {
                var (isError, message) = await agent.CallToolAsync(call.Tool, call.Args);

                isError.ShouldBeTrue(call.Tool);
                message.GetString().ShouldBe(NO_RECORDING, call.Tool);
            }
        }

        var (_, list) = await agent.CallToolAsync(ListRecordingsTool.NAME);
        list.GetProperty("recordings").EnumerateArray().Select(r => r.GetProperty("id").GetGuid()).ShouldBe([own]);
        (await OpenedLabelAsync(owner, named)).ShouldBe(visitBefore, "the agent's calls leave no new visit on the shared recording");

        // The server-wide link is still unopened: turning it into a named share shows no visit.
        (await ShareAsync(owner, linked, await UserIdOfAsync(owner, email))).EnsureSuccessStatusCode();
        (await OpenedLabelAsync(owner, linked)).ShouldBeNull("no link row was written for the agent's person");
        (await owner.GetFromJsonAsync<JsonNode>($"/api/recordings/{named}"))!["title"]!.GetValue<string>().ShouldBe("Shared by name");
    }

    // The owner's view of when the one person it is shared with opened it.
    private static async Task<string?> OpenedLabelAsync(HttpClient owner, Guid id)
    {
        var sharing = await owner.GetFromJsonAsync<JsonNode>($"/api/recordings/{id}/sharing");
        return sharing!["people"]!.AsArray().SingleOrDefault()?["openedLabel"]?.GetValue<string>();
    }
}
