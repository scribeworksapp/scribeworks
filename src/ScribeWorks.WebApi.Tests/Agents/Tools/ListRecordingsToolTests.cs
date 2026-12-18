using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Tags;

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

    [Test]
    public async Task ListRecordings_WithATag_ShouldGiveOnlyThose()
    {
        var (person, agent) = await PersonWithAgentAsync("list-tag@example.test");
        await using var _ = agent;
        var hiring = await TagKit.AddAsync(person, "Hiring");
        var board = await TagKit.AddAsync(person, "Board", "Board meetings");
        var a = await UploadAsync(person, "A", [Line(1, "x")], Day);
        var b = await UploadAsync(person, "B", [Line(1, "x")], Day.AddDays(1));
        await UploadAsync(person, "C", [Line(1, "x")], Day.AddDays(2));
        await TagKit.PutOnAsync(person, a, hiring);
        await TagKit.PutOnAsync(person, b, board);

        var (_, byName) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { tag = "hiring" });
        var (_, other) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { tag = " BOARD " });
        var (_, blank) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { tag = "  " });

        Titles(byName).ShouldBe(["A"]);
        Titles(other).ShouldBe(["B"]);
        Titles(blank).Count.ShouldBe(3);

        var (_, inRange) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { tag = "hiring", from = "2026-12-01", to = "2026-12-01" });
        var (_, outOfRange) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { tag = "hiring", from = "2026-12-02" });
        Titles(inRange).ShouldBe(["A"]);
        Titles(outOfRange).ShouldBeEmpty();

        (await person.DeleteAsync($"/api/recordings/{a}/tags/{hiring}")).EnsureSuccessStatusCode();
        var (_, afterRemoval) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { tag = "hiring" });
        Titles(afterRemoval).ShouldBeEmpty();
    }

    [Test]
    public async Task ListRecordings_WithATagAndACursor_ShouldFillEachPage()
    {
        var (person, agent) = await PersonWithAgentAsync("list-tag-page@example.test");
        await using var _ = agent;
        var tag = await TagKit.AddAsync(person, "Acme");
        for (var i = 0; i < 5; i++)
        {
            var id = await UploadAsync(person, $"Rec {i}", [Line(1, "x")], Day.AddDays(i));
            if (i % 2 == 0)
            {
                await TagKit.PutOnAsync(person, id, tag);
            }
        }

        var (_, first) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { tag = "Acme", limit = 2 });
        var (_, second) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { tag = "Acme", limit = 2, cursor = first.GetProperty("nextCursor").GetString() });

        Titles(first).ShouldBe(["Rec 4", "Rec 2"]);
        Titles(second).ShouldBe(["Rec 0"]);
        second.GetProperty("nextCursor").ValueKind.ShouldBe(System.Text.Json.JsonValueKind.Null);
    }

    [Test]
    public async Task ListRecordings_WithAnUnknownTag_ShouldNameTheOnesThereAre()
    {
        var (person, agent) = await PersonWithAgentAsync("list-tag-unknown@example.test");
        await using var _ = agent;
        await TagKit.AddAsync(person, "Hiring", "People");
        await TagKit.AddAsync(person, "1:1");
        await TagKit.AddAsync(person, "Acme rollout");

        var (isError, message) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { tag = "Nope" });

        isError.ShouldBeTrue();
        message.GetString().ShouldBe("tag must be one of your tags: 1:1, Acme rollout, Hiring.");
    }

    [Test]
    public async Task ListRecordings_WithATagAndNoTagsAtAll_ShouldSaySo()
    {
        var (_, agent) = await PersonWithAgentAsync("list-tag-none@example.test");
        await using var _ = agent;

        var (isError, message) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { tag = "Hiring" });

        isError.ShouldBeTrue();
        message.GetString().ShouldBe("You have no tags yet. Add them in Settings › Tags.");
    }

    [Test]
    public async Task ListRecordings_WithSomeoneElsesTag_ShouldRefuseAndNotNameIt()
    {
        var (person, agent) = await PersonWithAgentAsync("list-tag-mine@example.test");
        await using var _ = agent;
        var other = ClientFor(await TestUsers.ApprovedAsync("list-tag-theirs@example.test"));
        await TagKit.AddAsync(other, "Secret client");
        await TagKit.AddAsync(person, "Mine");

        var (isError, message) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { tag = "Secret client" });

        isError.ShouldBeTrue();
        message.GetString().ShouldBe("tag must be one of your tags: Mine.");
    }

    [Test]
    public async Task ListRecordings_WithATagNothingHas_ShouldHintNoMatch()
    {
        var (person, agent) = await PersonWithAgentAsync("list-tag-empty@example.test");
        await using var _ = agent;
        await TagKit.AddAsync(person, "Hiring");
        await UploadAsync(person, "Something", [Line(1, "x")], Day);

        var (_, json) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { tag = "Hiring" });

        json.GetProperty("hint").GetString().ShouldBe("No recordings match those filters.");
    }

    [Test]
    public async Task ListRecordings_ShouldCarryTheTagNames()
    {
        var (person, agent) = await PersonWithAgentAsync("list-tag-names@example.test");
        await using var _ = agent;
        var zed = await TagKit.AddAsync(person, "Zed");
        var acme = await TagKit.AddAsync(person, "Acme rollout");
        var gone = await TagKit.AddAsync(person, "Gone");
        var tagged = await UploadAsync(person, "Tagged", [Line(1, "x")], Day.AddDays(1));
        await UploadAsync(person, "Plain", [Line(1, "x")], Day);
        await TagKit.PutOnAsync(person, tagged, zed);
        await TagKit.PutOnAsync(person, tagged, acme);
        await TagKit.PutOnAsync(person, tagged, gone);
        (await person.DeleteAsync($"/api/tags/{gone}")).EnsureSuccessStatusCode();

        var (_, json) = await agent.CallToolAsync(ListRecordingsTool.NAME);

        var rows = json.GetProperty("recordings").EnumerateArray().ToList();
        rows[0].GetProperty("tags").EnumerateArray().Select(t => t.GetString()).ShouldBe(["Acme rollout", "Zed"]);
        rows[1].GetProperty("tags").GetArrayLength().ShouldBe(0);
        var (_, page) = await agent.CallToolAsync(ListRecordingsTool.NAME, new { limit = 1 });
        ContractShape.AssertMatches(Node(page), "mcp/list-recordings.json");
    }

    private static List<string?> Titles(System.Text.Json.JsonElement json)
        => json.GetProperty("recordings").EnumerateArray().Select(r => r.GetProperty("title").GetString()).ToList();
}
