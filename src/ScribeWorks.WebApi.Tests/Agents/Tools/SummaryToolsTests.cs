using System.Text.Json;
using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Summaries;

namespace ScribeWorks.WebApi.Tests.Agents.Tools;

// get_summary and list_action_items against real recordings and seeded summary rows, through /mcp.
[TestFixture]
[CancelAfter(60000)]
public class SummaryToolsTests : ToolsFixture
{
    private const string MARKDOWN = "The team agreed to ship on Monday.\n\n## Decisions\n- Ship on Monday. [12:18]\n\n## Action items\n- **Marco:** Fix the login bug. [11:20]\n- **No owner said:** Book the room.\n- **Lena:** Send the notes. [1:02:05]\n";

    private static readonly DateTimeOffset Day = new(2026, 12, 1, 9, 0, 0, TimeSpan.FromHours(7));

    private SummarySeed Seed => new(Factory.Services, Clock);

    private Task SeedAsync(Guid id, string? markdown = MARKDOWN, SummaryState state = SummaryState.Ready, string? error = null)
        => Seed.SummaryAsync(id, new SummarySpec
        {
            State = state,
            TemplateId = Guid.NewGuid(),
            TemplateName = "Meeting",
            TemplateVersion = 1,
            Error = error,
            PartsTotal = state == SummaryState.Summarising ? 2 : 0,
            Versions = markdown == null ? [] : [new SpecVersion(markdown)],
        });

    [Test]
    public async Task GetSummary_WhenReady_ShouldReturnSectionsWithLinks()
    {
        var (person, agent) = await PersonWithAgentAsync("sum-ready@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Weekly team sync", [Line(4, "words")], Day);
        await SeedAsync(id);

        var (isError, json) = await agent.CallToolAsync(GetSummaryTool.NAME, new { recording = id });

        isError.ShouldBeFalse();
        ContractShape.AssertMatches(Node(json), "mcp/get-summary.json");
        json.GetProperty("recording").GetProperty("url").GetString().ShouldBe($"{PUBLIC}/recordings/{id}");
        json.GetProperty("state").GetString().ShouldBe("ready");
        json.GetProperty("template").GetString().ShouldBe("Meeting");
        json.GetProperty("overview").GetString().ShouldBe("The team agreed to ship on Monday.");
        json.GetProperty("markdown").GetString().ShouldBe(MARKDOWN);
        json.GetProperty("note").ValueKind.ShouldBe(JsonValueKind.Null);
        var sections = json.GetProperty("sections").EnumerateArray().ToList();
        sections.Select(s => s.GetProperty("heading").GetString()).ShouldBe(["Decisions", "Action items"]);
        var items = sections[1].GetProperty("items").EnumerateArray().ToList();
        items[0].GetProperty("owner").GetString().ShouldBe("Marco");
        items[0].GetProperty("atMs").GetInt32().ShouldBe(680_000);
        items[0].GetProperty("url").GetString().ShouldBe($"{PUBLIC}/recordings/{id}?t=680");
        items[1].GetProperty("owner").ValueKind.ShouldBe(JsonValueKind.Null);
        items[1].GetProperty("atMs").ValueKind.ShouldBe(JsonValueKind.Null);
        items[1].GetProperty("url").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task GetSummary_WhenNone_ShouldSayUseGetTranscript()
    {
        var (person, agent) = await PersonWithAgentAsync("sum-none@example.test");
        await using var _ = agent;
        var none = await UploadAsync(person, "Weekly team sync", [Line(4, "words")], Day);
        var failed = await UploadAsync(person, "Failed one", [Line(4, "words")], Day.AddDays(1));
        await SeedAsync(failed, markdown: null, state: SummaryState.Failed, error: "The model did not answer.");

        var (isError, json) = await agent.CallToolAsync(GetSummaryTool.NAME, new { recording = none });
        var (failedError, failedJson) = await agent.CallToolAsync(GetSummaryTool.NAME, new { recording = failed });

        isError.ShouldBeFalse();
        ContractShape.AssertMatches(Node(json), "mcp/get-summary-none.json");
        json.GetProperty("note").GetString().ShouldBe(GetSummaryTool.NO_SUMMARY);
        json.GetProperty("markdown").ValueKind.ShouldBe(JsonValueKind.Null);
        json.GetProperty("sections").GetArrayLength().ShouldBe(0);
        failedError.ShouldBeFalse();
        failedJson.GetProperty("state").GetString().ShouldBe("failed");
        failedJson.GetProperty("note").GetString().ShouldBe(GetSummaryTool.FAILED);
    }

    [Test]
    public async Task GetSummary_WhenNotTheirs_ShouldSayNoRecording()
    {
        var (_, agent) = await PersonWithAgentAsync("sum-stranger@example.test");
        await using var _ = agent;
        var owner = ClientFor(await TestUsers.ApprovedAsync("sum-owner@example.test"));
        var theirs = await UploadAsync(owner, "Theirs", [Line(4, "words")], Day);
        await SeedAsync(theirs);

        foreach (var id in new[] { theirs.ToString(), Guid.NewGuid().ToString(), "not-a-guid" })
        {
            var (isError, message) = await agent.CallToolAsync(GetSummaryTool.NAME, new { recording = id });

            isError.ShouldBeTrue();
            message.GetString().ShouldBe(NO_RECORDING);
        }
    }

    [Test]
    public async Task GetSummary_WhenRegenerating_ShouldReturnCurrentVersion()
    {
        var (person, agent) = await PersonWithAgentAsync("sum-regen@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Weekly team sync", [Line(4, "words")], Day);
        await SeedAsync(id, state: SummaryState.Summarising);

        var (isError, json) = await agent.CallToolAsync(GetSummaryTool.NAME, new { recording = id });

        isError.ShouldBeFalse();
        json.GetProperty("state").GetString().ShouldBe("summarising");
        json.GetProperty("markdown").GetString().ShouldBe(MARKDOWN);
        json.GetProperty("note").GetString().ShouldBe(GetSummaryTool.REGENERATING);
    }

    [Test]
    public async Task ListActionItems_ForOneRecording_ShouldListOwnersTimesAndUrls()
    {
        var (person, agent) = await PersonWithAgentAsync("act-one@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Weekly team sync", [Line(4, "words")], Day);
        await SeedAsync(id);

        var (isError, json) = await agent.CallToolAsync(ListActionItemsTool.NAME, new { recording = id });

        isError.ShouldBeFalse();
        var items = json.GetProperty("items").EnumerateArray().ToList();
        items.Select(i => i.GetProperty("text").GetString()).ShouldBe(["Fix the login bug.", "Book the room.", "Send the notes."]);
        items.Select(i => i.GetProperty("owner").GetString()).ShouldBe(["Marco", null, "Lena"]);
        items.Select(i => i.GetProperty("atLabel").GetString()).ShouldBe(["11:20", null, "1:02:05"]);
        items[0].GetProperty("url").GetString().ShouldBe($"{PUBLIC}/recordings/{id}?t=680");
        items[2].GetProperty("url").GetString().ShouldBe($"{PUBLIC}/recordings/{id}?t=3725");
        items[0].GetProperty("recording").GetProperty("title").GetString().ShouldBe("Weekly team sync");
        json.GetProperty("nextCursor").ValueKind.ShouldBe(JsonValueKind.Null);
        json.GetProperty("hint").ValueKind.ShouldBe(JsonValueKind.Null);
        var (_, firstPage) = await agent.CallToolAsync(ListActionItemsTool.NAME, new { recording = id, limit = 1 });
        ContractShape.AssertMatches(Node(firstPage), "mcp/list-action-items.json");
    }

    [Test]
    public async Task ListActionItems_ForARange_ShouldSkipRecordingsWithoutASummaryAndPage()
    {
        var (person, agent) = await PersonWithAgentAsync("act-range@example.test");
        await using var _ = agent;
        var older = await UploadAsync(person, "Older", [Line(4, "words")], Day);
        await UploadAsync(person, "No summary", [Line(4, "words")], Day.AddDays(1));
        var newer = await UploadAsync(person, "Newer", [Line(4, "words")], Day.AddDays(2));
        var outside = await UploadAsync(person, "Outside", [Line(4, "words")], Day.AddDays(20));
        foreach (var id in new[] { older, newer, outside })
        {
            await SeedAsync(id);
        }

        var args = new { from = "2026-12-01", to = "2026-12-05", limit = 4 };
        var (_, first) = await agent.CallToolAsync(ListActionItemsTool.NAME, args);
        var (_, second) = await agent.CallToolAsync(ListActionItemsTool.NAME, new { args.from, args.to, limit = 4, cursor = first.GetProperty("nextCursor").GetString() });

        Titles(first).ShouldBe(["Newer", "Newer", "Newer", "Older"]);
        Titles(second).ShouldBe(["Older", "Older"]);
        first.GetProperty("nextCursor").GetString().ShouldNotBeNull();
        second.GetProperty("nextCursor").ValueKind.ShouldBe(JsonValueKind.Null);
        second.GetProperty("items")[0].GetProperty("recording").GetProperty("id").GetGuid().ShouldBe(older);
    }

    [Test]
    public async Task ListActionItems_WhenNothingToList_ShouldGiveAHint()
    {
        var (person, agent) = await PersonWithAgentAsync("act-empty@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Weekly team sync", [Line(4, "words")], Day);

        var (_, range) = await agent.CallToolAsync(ListActionItemsTool.NAME, new { from = "2026-12-01", to = "2026-12-05" });
        var (_, one) = await agent.CallToolAsync(ListActionItemsTool.NAME, new { recording = id });

        ContractShape.AssertMatches(Node(range), "mcp/list-action-items-empty.json");
        range.GetProperty("hint").GetString().ShouldBe(ListActionItemsTool.NONE_FOUND);
        one.GetProperty("hint").GetString().ShouldBe(ListActionItemsTool.NO_SUMMARY);
    }

    [Test]
    public async Task ListActionItems_WhenNoArguments_ShouldBeAnArgumentError()
    {
        var (person, agent) = await PersonWithAgentAsync("act-args@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Weekly team sync", [Line(4, "words")], Day);

        foreach (var args in new object?[] { null, new { recording = id, from = "2026-12-01" } })
        {
            var (isError, message) = await agent.CallToolAsync(ListActionItemsTool.NAME, args);

            isError.ShouldBeTrue();
            message.GetString()!.ShouldContain("recording");
            message.GetString()!.ShouldContain("from and to");
        }
    }

    [Test]
    public async Task ListActionItems_ShouldNotIncludeSharedRecordings()
    {
        const string email = "act-shared@example.test";
        var (person, agent) = await PersonWithAgentAsync(email);
        await using var _ = agent;
        var owner = ClientFor(await TestUsers.ApprovedAsync("act-shared-owner@example.test"));
        var shared = await UploadAsync(owner, "Shared with them", [Line(4, "words")], Day);
        await SeedAsync(shared);
        (await ShareAsync(owner, shared, await UserIdOfAsync(owner, email))).EnsureSuccessStatusCode();
        var own = await UploadAsync(person, "Mine", [Line(4, "words")], Day);
        await SeedAsync(own);

        var (_, range) = await agent.CallToolAsync(ListActionItemsTool.NAME, new { from = "2026-12-01", to = "2026-12-05" });
        var (isError, message) = await agent.CallToolAsync(ListActionItemsTool.NAME, new { recording = shared });
        var (summaryError, summaryMessage) = await agent.CallToolAsync(GetSummaryTool.NAME, new { recording = shared });

        Titles(range).Distinct().ShouldBe(["Mine"]);
        isError.ShouldBeTrue();
        message.GetString().ShouldBe(NO_RECORDING);
        summaryError.ShouldBeTrue();
        summaryMessage.GetString().ShouldBe(NO_RECORDING);
    }

    private static string?[] Titles(JsonElement page)
        => page.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("recording").GetProperty("title").GetString()).ToArray();
}
