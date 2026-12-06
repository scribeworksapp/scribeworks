using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Activity;
using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Agents.Mcp;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Agents.Search;

// search_recordings through /mcp as an agent, over recordings uploaded through the public API.
[TestFixture]
[CancelAfter(120000)]
public class SearchTests : RecordingsFixture
{
    private const string PUBLIC_URL = "https://scribe.example.com";

    protected override Dictionary<string, string?> ExtraConfig => new(base.ExtraConfig) { ["SCRIBEWORKS_PUBLIC_URL"] = PUBLIC_URL };

    [Test]
    public async Task Search_ShouldFindAPhraseInTranscriptWithItsTimeAndLink()
    {
        var owner = await OwnerAsync("phrase");
        var id = await AgentTestRecordings.UploadAsync(owner.Http, "Weekly team sync", [new SegmentInput(0, 4000, "Hello everyone."), new SegmentInput(754_000, 760_000, "We agreed to ship the beta on Thursday.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var (isError, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "ship the beta" });

        isError.ShouldBeFalse();
        var hit = json.GetProperty("hits").EnumerateArray().Single();
        hit.GetProperty("match").GetString().ShouldBe("transcript");
        hit.GetProperty("recording").GetProperty("id").GetGuid().ShouldBe(id);
        hit.GetProperty("recording").GetProperty("url").GetString().ShouldBe($"{PUBLIC_URL}/recordings/{id}");
        var line = hit.GetProperty("line");
        line.GetProperty("startMs").GetInt64().ShouldBe(754_000);
        line.GetProperty("at").GetString().ShouldBe("12:34");
        line.GetProperty("text").GetString().ShouldBe("We agreed to ship the beta on Thursday.");
        line.GetProperty("url").GetString().ShouldBe($"{PUBLIC_URL}/recordings/{id}?t=754");
        json.GetProperty("hint").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Search_ShouldFindTitlesFirst()
    {
        var owner = await OwnerAsync("titles");
        var said = await AgentTestRecordings.UploadAsync(owner.Http, "Standup", [new SegmentInput(0, 3000, "The budget is tight.")]);
        var titled = await AgentTestRecordings.UploadAsync(owner.Http, "Budget review", [new SegmentInput(0, 3000, "Numbers only.")], new DateTimeOffset(2026, 12, 1, 9, 0, 0, TimeSpan.Zero));
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var (_, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "budget" });

        var hits = json.GetProperty("hits").EnumerateArray().ToList();
        hits.Select(h => h.GetProperty("match").GetString()).ShouldBe(["title", "transcript"]);
        hits[0].GetProperty("recording").GetProperty("id").GetGuid().ShouldBe(titled);
        hits[0].GetProperty("line").ValueKind.ShouldBe(JsonValueKind.Null);
        hits[1].GetProperty("recording").GetProperty("id").GetGuid().ShouldBe(said);
    }

    [Test]
    public async Task Search_ShouldNotSeeOtherPeoplesOrDeletedRecordings()
    {
        var mine = await OwnerAsync("scope-mine");
        var theirs = await OwnerAsync("scope-theirs");
        var visible = await AgentTestRecordings.UploadAsync(mine.Http, "Mine", [new SegmentInput(0, 3000, "The zebra crossing plan.")]);
        var deleted = await AgentTestRecordings.UploadAsync(mine.Http, "Zebra deleted", [new SegmentInput(0, 3000, "Zebra zebra.")]);
        await AgentTestRecordings.UploadAsync(theirs.Http, "Zebra secrets", [new SegmentInput(0, 3000, "Zebra of someone else.")]);
        (await mine.Http.DeleteAsync($"/api/recordings/{deleted}")).EnsureSuccessStatusCode();
        await using var agent = await McpTestClient.ForAgentAsync(this, mine.Email, "read");

        var (_, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "zebra" });

        json.GetProperty("hits").EnumerateArray().Select(h => h.GetProperty("recording").GetProperty("id").GetGuid()).ShouldBe([visible]);
    }

    [Test]
    public async Task Search_WhenARecordingIsSharedWithThePerson_ShouldNotFindIt()
    {
        var owner = await OwnerAsync("shared-owner");
        var viewer = await OwnerAsync("shared-viewer");
        var id = await AgentTestRecordings.UploadAsync(owner.Http, "Shared zebra", [new SegmentInput(0, 3000, "Zebra talk.")]);
        (await ShareAsync(owner.Http, id, await UserIdOfAsync(owner.Http, viewer.Email))).EnsureSuccessStatusCode();
        (await OpenAsViewerAsync(viewer.Http, id)).EnsureSuccessStatusCode();
        await using var agent = await McpTestClient.ForAgentAsync(this, viewer.Email, "read");

        var (_, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "zebra" });

        json.GetProperty("hits").GetArrayLength().ShouldBe(0);
    }

    [TestCase("NEAR(")]
    [TestCase("beta AND OR NOT")]
    [TestCase("title:beta")]
    public async Task Search_WithFtsOperatorsInQuery_ShouldTreatThemAsWords(string query)
    {
        var owner = await OwnerAsync($"ops-{Math.Abs(query.GetHashCode())}");
        await AgentTestRecordings.UploadAsync(owner.Http, "Ops", [new SegmentInput(0, 3000, "The beta ships soon.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var (isError, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query });

        isError.ShouldBeFalse();
        json.GetProperty("hits").GetArrayLength().ShouldBe(0, "the operators are words nobody said");
    }

    [TestCase("NEAR(beta budget)", "ships")]
    [TestCase("beta OR budget", "ships")]
    [TestCase("beta AND ships", "ships")]
    [TestCase("beta NOT ships", "ships")]
    [TestCase("text:beta", "ships")]
    [TestCase("\"beta ships", "ships")]
    [TestCase("beta* ships^", "ships")]
    public async Task Search_WithOperatorsBesideRealWords_ShouldRunAsPlainWords(string query, string _)
    {
        var owner = await OwnerAsync($"reach-{Math.Abs(query.GetHashCode())}");
        await AgentTestRecordings.UploadAsync(owner.Http, "Reach", [new SegmentInput(0, 3000, "The beta ships near the budget and not text or other.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var (isError, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query });

        isError.ShouldBeFalse();
        json.GetProperty("hits").GetArrayLength().ShouldBeLessThanOrEqualTo(1);
    }

    [TestCase("   ", "query")]
    [TestCase("\"*-()", "query")]
    [TestCase("\"", "query")]
    [TestCase("*", "query")]
    [TestCase("-", "query")]
    public async Task Search_WithBlankOrWordlessQuery_ShouldNameTheArgument(string query, string argument)
    {
        var (isError, message) = await CallAsync(new { query });

        isError.ShouldBeTrue();
        message.GetString()!.ShouldStartWith(argument);
    }

    [Test]
    public async Task Search_WithQueryOver300Characters_ShouldNameTheArgument()
    {
        var (isError, message) = await CallAsync(new { query = new string('a', 301) });

        isError.ShouldBeTrue();
        message.GetString()!.ShouldStartWith("query");
    }

    [TestCase(0)]
    [TestCase(26)]
    [TestCase(-3)]
    public async Task Search_WithLimitOutsideRange_ShouldNameTheArgument(int limit)
    {
        var (isError, message) = await CallAsync(new { query = "beta", limit });

        isError.ShouldBeTrue();
        message.GetString()!.ShouldStartWith("limit");
    }

    private async Task<(bool IsError, JsonElement Json)> CallAsync(object args)
    {
        var owner = await OwnerAsync($"args-{Guid.NewGuid():N}");
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");
        return await agent.CallToolAsync(SearchRecordingsTool.NAME, args);
    }

    [Test]
    public async Task Search_WithOperatorsAroundARealWord_ShouldStillFindIt()
    {
        var owner = await OwnerAsync("ops-word");
        await AgentTestRecordings.UploadAsync(owner.Http, "Ops", [new SegmentInput(0, 3000, "The beta ships.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var (_, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "\"beta\"* -(" });

        json.GetProperty("hits").GetArrayLength().ShouldBe(1);
    }

    [Test]
    public async Task Search_ShouldIgnoreAccents()
    {
        var owner = await OwnerAsync("accents");
        await AgentTestRecordings.UploadAsync(owner.Http, "Lunch", [new SegmentInput(0, 3000, "We met at the café.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var (_, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "cafe" });

        json.GetProperty("hits").EnumerateArray().Single().GetProperty("line").GetProperty("text").GetString().ShouldBe("We met at the café.");
    }

    [Test]
    public async Task Search_ShouldHonourFromToSourceAndLimit()
    {
        var owner = await OwnerAsync("filters");
        var early = await AgentTestRecordings.UploadAsync(owner.Http, "Early", [new SegmentInput(0, 3000, "Roadmap one.")], new DateTimeOffset(2026, 11, 1, 10, 0, 0, TimeSpan.FromHours(7)));
        var middle = await AgentTestRecordings.UploadAsync(owner.Http, "Middle", [new SegmentInput(0, 3000, "Roadmap two.")], new DateTimeOffset(2026, 11, 15, 1, 0, 0, TimeSpan.FromHours(7)));
        var late = await UploadMicAsync(owner.Http, "Late", "Roadmap three.", new DateTimeOffset(2026, 12, 1, 10, 0, 0, TimeSpan.FromHours(7)));
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        (await IdsAsync(agent, new { query = "roadmap", from = "2026-11-15" })).ShouldBe([late, middle], "newest first; the 15th counts from the recording's own clock");
        (await IdsAsync(agent, new { query = "roadmap", to = "2026-11-15" })).ShouldBe([middle, early], "to includes its whole day");
        (await IdsAsync(agent, new { query = "roadmap", from = "2026-11-02", to = "2026-11-14" })).ShouldBeEmpty();
        (await IdsAsync(agent, new { query = "roadmap", source = "mic" })).ShouldBe([late]);
        (await IdsAsync(agent, new { query = "roadmap", limit = 2 })).Count.ShouldBe(2);
        var (isError, message) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "roadmap", source = "vinyl" });
        isError.ShouldBeTrue();
        message.GetString()!.ShouldContain("source");
        var (badDate, dateMessage) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "roadmap", from = "last week" });
        badDate.ShouldBeTrue();
        dateMessage.GetString()!.ShouldContain("from");
    }

    [Test]
    public async Task Search_WhenNothingRecorded_ShouldHint()
    {
        var owner = await OwnerAsync("empty");
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var (_, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "anything" });

        json.GetProperty("hits").GetArrayLength().ShouldBe(0);
        json.GetProperty("hint").GetString().ShouldBe("No recordings yet. Record or import on the ScribeWorks phone app.");
    }

    [Test]
    public async Task Search_WhenRecordingsExistButNothingMatches_ShouldNotHint()
    {
        var owner = await OwnerAsync("nomatch");
        await AgentTestRecordings.UploadAsync(owner.Http, "Something", [new SegmentInput(0, 3000, "Words.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var (_, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "zzzz" });

        json.GetProperty("hint").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Search_ShouldRecordItsTargetInTheActivityLog()
    {
        var owner = await OwnerAsync("activity");
        await AgentTestRecordings.UploadAsync(owner.Http, "Log", [new SegmentInput(0, 3000, "Needle in text.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "needle" });

        var rows = await AgentConnectionsHelper.InScopeAsync(this, async services =>
        {
            var user = await services.GetRequiredService<IUserAccounts>().SignInAsync(owner.Email, "activity", null);
            return (await services.GetRequiredService<IAgentActivityLog>().PageAsync(user.Id, null, null, 50)).Rows;
        });
        var row = rows.Single(r => r.Tool == SearchRecordingsTool.NAME);
        row.Target.ShouldBe("\"needle\" · 1 found");
    }

    [Test]
    public async Task SearchRecordings_RealData_ShouldMatchGolden()
    {
        var owner = await OwnerAsync("golden");
        await AgentTestRecordings.UploadAsync(owner.Http, "Beta plan", [new SegmentInput(754_000, 760_000, "We agreed to ship the beta on Thursday.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var (_, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "beta" });

        json.GetProperty("hits").GetArrayLength().ShouldBe(2, "the title, then the line");
        ContractShape.AssertMatches(JsonNode.Parse(json.GetRawText()), "mcp/search-recordings.json");
    }

    private async Task<(HttpClient Http, string Email)> OwnerAsync(string name)
    {
        var email = $"search-{name}@example.test";
        await TestUsers.ApprovedAsync(email);
        return (ClientFor(email), email);
    }

    private static async Task<Guid> UploadMicAsync(HttpClient client, string title, string text, DateTimeOffset recordedAt)
    {
        var request = new CreateRecordingRequest("mic", "Phone mic", Guid.NewGuid().ToString("N"), title, recordedAt, 3000, null, "en", "whisper-small", [new SegmentInput(0, 3000, text)]);
        var response = await client.PostAsJsonAsync("/api/recordings", request);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
    }

    private static async Task<List<Guid>> IdsAsync(McpTestClient agent, object args)
    {
        var (isError, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, args);
        isError.ShouldBeFalse();
        return json.GetProperty("hits").EnumerateArray().Select(h => h.GetProperty("recording").GetProperty("id").GetGuid()).ToList();
    }
}
