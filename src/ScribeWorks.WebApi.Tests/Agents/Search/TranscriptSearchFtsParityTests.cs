using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Agents.Mcp;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Agents.Search;

// Cross-provider behaviour aligned with SQLite FTS5 unicode61 remove_diacritics=2 and token boundaries.
[TestFixture]
[CancelAfter(120000)]
public class TranscriptSearchFtsParityTests : RecordingsFixture
{
    [Test]
    public async Task Search_WhenTextHasGermanStreet_ShouldFindNativeSpelling()
    {
        var owner = await OwnerAsync("strasse");
        await AgentTestRecordings.UploadAsync(owner.Http, "German", [new SegmentInput(0, 3000, "Turn at the Straße sign.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        (await HitCountAsync(agent, "straße")).ShouldBe(1);
    }

    [Test]
    public async Task Search_WithIzmir_ShouldFindTheCapitalI()
    {
        var owner = await OwnerAsync("izmir");
        await AgentTestRecordings.UploadAsync(owner.Http, "Turkey", [new SegmentInput(0, 3000, "Flights to İzmir.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        (await HitCountAsync(agent, "izmir")).ShouldBe(1);
    }

    [Test]
    public async Task Search_WithElanAccent_ShouldFindFoldedElan()
    {
        var owner = await OwnerAsync("elan");
        await AgentTestRecordings.UploadAsync(owner.Http, "French", [new SegmentInput(0, 3000, "An élan toward the finish.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        (await HitCountAsync(agent, "elan")).ShouldBe(1);
    }

    [Test]
    public async Task Search_WithDecomposedCafe_ShouldFindCafeQuery()
    {
        var owner = await OwnerAsync("decomposed-cafe");
        var decomposed = string.Concat("We met at the cafe", "\u0301", " downtown.");
        await AgentTestRecordings.UploadAsync(owner.Http, "Coffee", [new SegmentInput(0, 3000, decomposed)]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        (await HitCountAsync(agent, "cafe")).ShouldBe(1);
    }

    [Test]
    public async Task Search_WithThaiSyllable_ShouldKeepTheToneMarkInTheToken()
    {
        var owner = await OwnerAsync("thai");
        await AgentTestRecordings.UploadAsync(owner.Http, "Thai", [new SegmentInput(0, 3000, "เลข เก้า มาครบ.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        (await HitCountAsync(agent, "เก้า")).ShouldBe(1);
    }

    [Test]
    public async Task Search_WithPunctuationBoundaries_ShouldSplitLikeUnicode61()
    {
        var owner = await OwnerAsync("punct");
        await AgentTestRecordings.UploadAsync(owner.Http, "Tokens", [
            new SegmentInput(0, 3000, "Write alice@example.test then foo-bar, foo_bar, and v1.2 notes."),
        ]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        (await HitCountAsync(agent, "alice")).ShouldBe(1);
        (await HitCountAsync(agent, "foo")).ShouldBe(1);
        (await HitCountAsync(agent, "v1")).ShouldBe(1);
    }

    [Test]
    public async Task Search_WhenTitleUsesNonAsciiCase_ShouldNotBeatSQLiteTitleRules()
    {
        var owner = await OwnerAsync("title-case");
        await AgentTestRecordings.UploadAsync(owner.Http, "Élan", [new SegmentInput(0, 3000, "Body without that word.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var (_, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "élan" });
        json.GetProperty("hits").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task Search_WithDenseVersusLongNeedleSegment_ShouldPreferTheShortHitAtLimitOne()
    {
        var owner = await OwnerAsync("rank");
        var filler = string.Join(' ', Enumerable.Repeat("noise", 50));
        var shortId = await AgentTestRecordings.UploadAsync(owner.Http, "Short", [new SegmentInput(0, 3000, "needle")]);
        await AgentTestRecordings.UploadAsync(owner.Http, "Long", [new SegmentInput(0, 3000, $"needle needle {filler}")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var (_, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "needle", limit = 1 });
        var hit = json.GetProperty("hits").EnumerateArray().Single();
        hit.GetProperty("recording").GetProperty("id").GetGuid().ShouldBe(shortId);
        hit.GetProperty("line").GetProperty("text").GetString().ShouldBe("needle");
    }

    private static async Task<int> HitCountAsync(McpTestClient agent, string query)
    {
        var (isError, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query });
        isError.ShouldBeFalse();
        return json.GetProperty("hits").GetArrayLength();
    }

    private async Task<(HttpClient Http, string Email)> OwnerAsync(string name)
    {
        var email = $"fts-parity-{name}@example.test";
        await TestUsers.ApprovedAsync(email);
        return (ClientFor(email), email);
    }
}