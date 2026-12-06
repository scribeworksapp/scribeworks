using Microsoft.Extensions.DependencyInjection;
using System.Text.Json;
using ScribeWorks.WebApi.Features.Agents.Activity;
using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Tests.Agents.Mcp;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Agents.Tools;

// Speakers for agents: names on lines, speakers on get_recording and search hits, and rename_speaker.
[TestFixture]
[CancelAfter(60000)]
public class SpeakerToolsTests : ToolsFixture
{
    private static readonly IReadOnlyList<Features.Recordings.Contracts.SegmentInput> Lines =
    [
        Line(4, "Morning everyone, the beta ships Thursday."),
        Line(20, "Sounds good to me."),
        Line(40, "Any blockers before we close?"),
    ];

    // Lines 0 and 2 are Speaker 1 (unnamed), line 1 is Mara.
    private async Task<(HttpClient Person, McpTestClient Agent, Guid Id)> SpeakersRecordingAsync(string email, string title = "Weekly sync")
    {
        var (person, agent) = await PersonWithAgentAsync(email);
        var id = await UploadAsync(person, title, Lines);
        await SeedSpeakersAsync(id, (1, null, [0, 2]), (2, "Mara", [1]));
        return (person, agent, id);
    }

    private static string[] Labels(JsonElement page) => page.GetProperty("lines").EnumerateArray().Select(l => l.GetProperty("speaker").GetString() ?? "-").ToArray();

    private static async Task<Guid> SpeakerIdAsync(McpTestClient agent, Guid recording, int number)
    {
        var (_, json) = await agent.CallToolAsync(GetRecordingTool.NAME, new { recording });
        return json.GetProperty("speakers").EnumerateArray().ElementAt(number - 1).GetProperty("id").GetGuid();
    }

    [Test]
    public async Task GetTranscript_WhenSpeakersAreKnown_ShouldNameTheSpeakerOnEachLine()
    {
        var (_, agent, id) = await SpeakersRecordingAsync("spk-lines@example.test");
        await using var _ = agent;

        var (isError, page) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id });

        isError.ShouldBeFalse();
        Labels(page).ShouldBe(["Speaker 1", "Mara", "Speaker 1"]);
        var ids = page.GetProperty("lines").EnumerateArray().Select(l => l.GetProperty("speakerId").GetGuid()).ToArray();
        ids[0].ShouldBe(ids[2]);
        ids[1].ShouldNotBe(ids[0]);
    }

    [Test]
    public async Task SearchRecordings_WhenTwoLinesShareTimeAndText_ShouldNameEachLinesOwnSpeaker()
    {
        var (person, agent) = await PersonWithAgentAsync("spk-dup@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Echo", [Line(4, "Right, agreed."), Line(4, "Right, agreed.")]);
        await SeedSpeakersAsync(id, (1, "Ana", [0]), (2, "Ben", [1]));

        var (isError, json) = await agent.CallToolAsync("search_recordings", new { query = "agreed" });

        isError.ShouldBeFalse();
        json.GetProperty("hits").EnumerateArray().Select(h => h.GetProperty("line").GetProperty("speaker").GetString()).Order()
            .ShouldBe(["Ana", "Ben"]);
    }

    [Test]
    public async Task GetTranscript_WhenNoSpeakers_ShouldGiveNull()
    {
        var (person, agent) = await PersonWithAgentAsync("spk-none@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "No speakers", Lines);

        var (_, page) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id });

        page.GetProperty("lines").EnumerateArray().ShouldAllBe(l => l.GetProperty("speaker").ValueKind == JsonValueKind.Null && l.GetProperty("speakerId").ValueKind == JsonValueKind.Null);
    }

    [Test]
    public async Task GetTranscript_WhenSpeakersAreMerged_ShouldFollowTheMerge()
    {
        var (_, agent, id) = await SpeakersRecordingAsync("spk-merge@example.test");
        await using var _ = agent;
        await SetMergedAsync(id, 1, 2);

        var (_, page) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id });

        Labels(page).ShouldBe(["Mara", "Mara", "Mara"]);
    }

    [Test]
    public async Task GetRecording_ShouldListEffectiveSpeakers()
    {
        var (_, agent, id) = await SpeakersRecordingAsync("spk-recording@example.test");
        await using var _ = agent;

        var (_, json) = await agent.CallToolAsync(GetRecordingTool.NAME, new { recording = id });

        json.GetProperty("speakers").EnumerateArray().Select(s => (s.GetProperty("label").GetString(), s.GetProperty("named").GetBoolean()))
            .ShouldBe([("Speaker 1", false), ("Mara", true)]);

        await SetMergedAsync(id, 1, 2);
        var (_, merged) = await agent.CallToolAsync(GetRecordingTool.NAME, new { recording = id });
        merged.GetProperty("speakers").GetArrayLength().ShouldBe(1, "a merged speaker is no longer effective");
    }

    [Test]
    public async Task GetRecording_WhenNoSpeakers_ShouldGiveAnEmptyList()
    {
        var (person, agent) = await PersonWithAgentAsync("spk-recording-none@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "No speakers", Lines);

        var (_, json) = await agent.CallToolAsync(GetRecordingTool.NAME, new { recording = id });

        json.GetProperty("speakers").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task SearchRecordings_ShouldNameTheSpeakerOfATranscriptHit()
    {
        var (_, agent, _) = await SpeakersRecordingAsync("spk-search@example.test");
        await using var _ = agent;

        var (_, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "sounds good" });

        ContractShape.AssertMatches(Node(json), "mcp/search-recordings.json");
        var line = json.GetProperty("hits").EnumerateArray().Single().GetProperty("line");
        line.GetProperty("speaker").GetString().ShouldBe("Mara");
        line.GetProperty("speakerId").ValueKind.ShouldBe(JsonValueKind.String);
    }

    [Test]
    public async Task RenameSpeaker_ShouldRenameAndShowOnTheNextTranscriptRead()
    {
        var (_, agent, id) = await SpeakersRecordingAsync("spk-rename@example.test");
        await using var _ = agent;
        var one = await SpeakerIdAsync(agent, id, 1);

        var (isError, json) = await agent.CallToolAsync(RenameSpeakerTool.NAME, new { recording = id, speaker = one, name = "  Lena Fischer  " });

        isError.ShouldBeFalse();
        ContractShape.AssertMatches(Node(json), "mcp/rename-speaker.json");
        json.GetProperty("recording").GetProperty("url").GetString().ShouldBe($"{PUBLIC}/recordings/{id}");
        json.GetProperty("speaker").GetProperty("id").GetGuid().ShouldBe(one);
        json.GetProperty("speaker").GetProperty("label").GetString().ShouldBe("Lena Fischer");
        json.GetProperty("speaker").GetProperty("named").GetBoolean().ShouldBeTrue();
        var (_, page) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id });
        Labels(page).ShouldBe(["Lena Fischer", "Mara", "Lena Fischer"]);
        (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == 1).Name.ShouldBe("Lena Fischer");
    }

    [Test]
    public async Task RenameSpeaker_WithNullName_ShouldGoBackToSpeakerN()
    {
        var (_, agent, id) = await SpeakersRecordingAsync("spk-clear@example.test");
        await using var _ = agent;
        var two = await SpeakerIdAsync(agent, id, 2);

        foreach (var name in new string?[] { null, "   " })
        {
            await agent.CallToolAsync(RenameSpeakerTool.NAME, new { recording = id, speaker = two, name = "Someone" });
            var (isError, json) = await agent.CallToolAsync(RenameSpeakerTool.NAME, new { recording = id, speaker = two, name });

            isError.ShouldBeFalse();
            json.GetProperty("speaker").GetProperty("label").GetString().ShouldBe("Speaker 2");
            json.GetProperty("speaker").GetProperty("named").GetBoolean().ShouldBeFalse();
        }

        (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == 2).Name.ShouldBeNull();
    }

    [Test]
    public async Task RenameSpeaker_WithTooLongName_ShouldNameTheArgument()
    {
        var (_, agent, id) = await SpeakersRecordingAsync("spk-long@example.test");
        await using var _ = agent;
        var one = await SpeakerIdAsync(agent, id, 1);

        var (isError, message) = await agent.CallToolAsync(RenameSpeakerTool.NAME, new { recording = id, speaker = one, name = new string('a', 101) });

        isError.ShouldBeTrue();
        message.GetString()!.ShouldContain("name");
        (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == 1).Name.ShouldBeNull();
    }

    [Test]
    public async Task RenameSpeaker_WithoutRenameScope_ShouldBeRefused()
    {
        const string email = "spk-readonly@example.test";
        var person = ClientFor(await TestUsers.ApprovedAsync(email));
        await using var agent = await McpTestClient.ForAgentAsync(this, email, "read");
        var id = await UploadAsync(person, "Read only", Lines);
        await SeedSpeakersAsync(id, (1, null, [0]));
        var one = await SpeakerIdAsync(agent, id, 1);

        var (isError, message) = await agent.CallToolAsync(RenameSpeakerTool.NAME, new { recording = id, speaker = one, name = "Nope" });

        isError.ShouldBeTrue();
        message.GetString().ShouldBe(Golden.Load("mcp/error-not-allowed.json")["message"]!.GetValue<string>());
        (await ReadSpeakersAsync(id)).Speakers.Single().Name.ShouldBeNull();
    }

    [Test]
    public async Task RenameSpeaker_WhenRecordingIsAnotherPersonsOrShared_ShouldSayNoRecording()
    {
        const string email = "spk-stranger@example.test";
        var (_, agent) = await PersonWithAgentAsync(email);
        await using var _ = agent;
        var owner = ClientFor(await TestUsers.ApprovedAsync("spk-owner@example.test"));
        var theirs = await UploadAsync(owner, "Theirs", Lines);
        var shared = await UploadAsync(owner, "Shared", Lines);
        await SeedSpeakersAsync(theirs, (1, null, [0]));
        await SeedSpeakersAsync(shared, (1, null, [0]));
        var speakerOfShared = (await ReadSpeakersAsync(shared)).Speakers.Single().Id;
        (await ShareAsync(owner, shared, await UserIdOfAsync(owner, email))).EnsureSuccessStatusCode();

        foreach (var (recording, speaker) in new[] { (theirs, (await ReadSpeakersAsync(theirs)).Speakers.Single().Id), (shared, speakerOfShared), (Guid.NewGuid(), Guid.NewGuid()) })
        {
            var (isError, message) = await agent.CallToolAsync(RenameSpeakerTool.NAME, new { recording, speaker, name = "Mine now" });

            isError.ShouldBeTrue();
            message.GetString().ShouldBe(NO_RECORDING);
        }

        (await ReadSpeakersAsync(theirs)).Speakers.Single().Name.ShouldBeNull();
    }

    [Test]
    public async Task RenameSpeaker_WhenSpeakerUnknown_ShouldSayNoSpeaker()
    {
        var (_, agent, id) = await SpeakersRecordingAsync("spk-unknown@example.test");
        var (_, otherAgent, other) = await SpeakersRecordingAsync("spk-unknown-b@example.test");
        await using var _ = agent;
        await using var __ = otherAgent;
        var foreign = await SpeakerIdAsync(otherAgent, other, 1);
        var merged = await SpeakerIdAsync(agent, id, 1);
        await SetMergedAsync(id, 1, 2);

        foreach (var speaker in new[] { Guid.NewGuid().ToString(), "not-a-guid", foreign.ToString(), merged.ToString() })
        {
            var (isError, message) = await agent.CallToolAsync(RenameSpeakerTool.NAME, new { recording = id, speaker, name = "Nope" });

            isError.ShouldBeTrue(speaker);
            message.GetString().ShouldBe("No speaker with that id in this recording.", speaker);
        }
    }

    [Test]
    public async Task RenameSpeaker_WhenSpeakersBusy_ShouldSayTryAgain()
    {
        var (_, agent, id) = await SpeakersRecordingAsync("spk-busy@example.test");
        await using var _ = agent;
        var one = await SpeakerIdAsync(agent, id, 1);
        await SetStateAsync(id, SpeakersState.Running, 40);

        var (isError, message) = await agent.CallToolAsync(RenameSpeakerTool.NAME, new { recording = id, speaker = one, name = "Nope" });

        isError.ShouldBeTrue();
        message.GetString().ShouldBe("Speakers are being worked out for this recording. Try again in a minute.");
        (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == 1).Name.ShouldBeNull();
    }

    [Test]
    public async Task RenameSpeaker_ShouldWriteOneActivityRow()
    {
        const string email = "spk-activity@example.test";
        var (_, agent, id) = await SpeakersRecordingAsync(email, "Weekly sync");
        await using var _ = agent;
        var one = await SpeakerIdAsync(agent, id, 1);

        await agent.CallToolAsync(RenameSpeakerTool.NAME, new { recording = id, speaker = one, name = "Lena" });

        var rows = (await ActivityOfAsync(email)).Where(r => r.Tool == RenameSpeakerTool.NAME).ToList();
        var row = rows.ShouldHaveSingleItem();
        row.Target.ShouldBe("Weekly sync · Speaker 1 → Lena");
        row.RecordingId.ShouldBe(id);
    }

    private Task<IReadOnlyList<AgentActivity>> ActivityOfAsync(string email)
        => AgentConnectionsHelper.InScopeAsync(this, async services =>
        {
            var user = await services.GetRequiredService<Features.Accounts.IUserAccounts>().SignInAsync(email, email.Split('@')[0], null);
            return (await services.GetRequiredService<IAgentActivityLog>().PageAsync(user.Id, null, null, 50)).Rows;
        });
}
