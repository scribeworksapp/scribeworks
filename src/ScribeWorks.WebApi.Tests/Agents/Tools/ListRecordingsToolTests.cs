using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Agents.Tools;

[TestFixture]
[CancelAfter(60000)]
public class ListRecordingsToolTests : ToolsFixture
{
    private static readonly DateTimeOffset Day = new(2026, 12, 1, 9, 0, 0, TimeSpan.FromHours(7));

    [Test]
    public async Task ListRecordings_ShouldBeNewestFirstWithLinks()
    {
        var (person, agent) = await PersonWithAgentAsync("list-order@example.test");
        var older = await UploadAsync(person, "Older", [Line(1, "one two three")], Day);
        var newer = await UploadAsync(person, "Newer", [Line(1, "four five")], Day.AddDays(2));
        await using var _ = agent;

        var (isError, json) = await agent.CallToolAsync(ListRecordingsTool.NAME);

        isError.ShouldBeFalse();
        var recordings = json.GetProperty("recordings").EnumerateArray().ToList();
        recordings.Select(r => r.GetProperty("title").GetString()).ShouldBe(["Newer", "Older"]);
        recordings[0].GetProperty("url").GetString().ShouldBe($"{PUBLIC}/recordings/{newer}");
        recordings[1].GetProperty("id").GetGuid().ShouldBe(older);
        recordings[1].GetProperty("words").GetInt32().ShouldBe(3);
        recordings[1].GetProperty("recordedAt").GetString().ShouldBe("2026-12-01T09:00:00+07:00");
        recordings[1].GetProperty("recordedLabel").GetString().ShouldBe("Tue 1 Dec, 09:00");
        json.GetProperty("hint").ValueKind.ShouldBe(System.Text.Json.JsonValueKind.Null);

        var (_, firstPage) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { limit = 1 });
        ContractShape.AssertMatches(Node(firstPage), "mcp/list-recordings.json");
    }

    [Test]
    public async Task ListRecordings_ShouldPageWithCursor()
    {
        var (person, agent) = await PersonWithAgentAsync("list-page@example.test");
        await using var _ = agent;
        for (var i = 0; i < 5; i++)
        {
            await UploadAsync(person, $"Rec {i}", [Line(1, "words")], Day.AddDays(i));
        }

        var (_, first) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { limit = 2 });
        var (_, second) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { limit = 2, cursor = first.GetProperty("nextCursor").GetString() });
        var (_, third) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { limit = 2, cursor = second.GetProperty("nextCursor").GetString() });

        Titles(first).ShouldBe(["Rec 4", "Rec 3"]);
        Titles(second).ShouldBe(["Rec 2", "Rec 1"]);
        Titles(third).ShouldBe(["Rec 0"]);
        third.GetProperty("nextCursor").ValueKind.ShouldBe(System.Text.Json.JsonValueKind.Null);
    }

    [Test]
    public async Task ListRecordings_ShouldFilterByDateAndSource()
    {
        var (person, agent) = await PersonWithAgentAsync("list-filter@example.test");
        await using var _ = agent;
        await UploadAsync(person, "Early", [Line(1, "a")], new DateTimeOffset(2026, 11, 20, 8, 0, 0, TimeSpan.Zero));
        // 02:00 on 5 Dec at +07:00 is still 4 Dec in UTC: the day is the one the recording was made in.
        await UploadAsync(person, "Edge", [Line(1, "b")], new DateTimeOffset(2026, 12, 5, 2, 0, 0, TimeSpan.FromHours(7)));
        await UploadAsync(person, "Late", [Line(1, "c")], new DateTimeOffset(2026, 12, 20, 8, 0, 0, TimeSpan.Zero));

        var (_, since) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { from = "2026-12-05" });
        var (_, between) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { from = "2026-12-01", to = "2026-12-05" });
        var (_, files) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { source = "file" });
        var (_, mics) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { source = "mic" });

        Titles(since).ShouldBe(["Late", "Edge"]);
        Titles(between).ShouldBe(["Edge"]);
        Titles(files).Count.ShouldBe(3);
        Titles(mics).ShouldBeEmpty();
    }

    [Test]
    public async Task ListRecordings_WithBadArguments_ShouldNameTheArgument()
    {
        var (_, agent) = await PersonWithAgentAsync("list-bad@example.test");
        await using var _ = agent;

        (await agent.CallToolAsync(ListRecordingsTool.NAME, new { from = "yesterday" })).Json.GetString().ShouldStartWith("from must be");
        (await agent.CallToolAsync(ListRecordingsTool.NAME, new { source = "radio" })).Json.GetString().ShouldStartWith("source must be");
        (await agent.CallToolAsync(ListRecordingsTool.NAME, new { cursor = "not a cursor" })).Json.GetString().ShouldStartWith("cursor ");
    }

    [Test]
    public async Task ListRecordings_WhenEmpty_ShouldHint()
    {
        var (person, agent) = await PersonWithAgentAsync("list-empty@example.test");
        await using var _ = agent;

        var (isError, json) = await agent.CallToolAsync(ListRecordingsTool.NAME);

        isError.ShouldBeFalse();
        json.GetProperty("hint").GetString().ShouldBe("No recordings yet. Record or import on the ScribeWorks phone app.");
        json.GetProperty("recordings").GetArrayLength().ShouldBe(0);
        ContractShape.AssertMatches(Node(json), "mcp/list-recordings-empty.json");

        await UploadAsync(person, "Something", [Line(1, "words")]);
        var (_, none) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { source = "mic" });
        none.GetProperty("hint").GetString().ShouldBe("No recordings match those filters.");
    }

    [Test]
    public async Task ListRecordings_ShouldLeaveOutOtherPeoplesAndDeletedRecordings()
    {
        var (person, agent) = await PersonWithAgentAsync("list-own@example.test");
        await using var _ = agent;
        var other = ClientFor(await TestUsers.ApprovedAsync("list-other@example.test"));
        await UploadAsync(other, "Not mine", [Line(1, "secret")]);
        await UploadAsync(person, "Mine", [Line(1, "words")]);
        var gone = await UploadAsync(person, "Deleted", [Line(1, "words")]);
        (await person.DeleteAsync($"/api/recordings/{gone}")).EnsureSuccessStatusCode();

        var (_, json) = await agent.CallToolAsync(ListRecordingsTool.NAME);

        Titles(json).ShouldBe(["Mine"]);
    }

    private static List<string?> Titles(System.Text.Json.JsonElement json)
        => json.GetProperty("recordings").EnumerateArray().Select(r => r.GetProperty("title").GetString()).ToList();
}
