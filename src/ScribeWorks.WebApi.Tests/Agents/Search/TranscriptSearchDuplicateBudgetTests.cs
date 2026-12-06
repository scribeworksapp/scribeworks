using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Agents.Mcp;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Agents.Search;

[TestFixture]
[CancelAfter(120000)]
public class TranscriptSearchDuplicateBudgetTests : RecordingsFixture
{
    private static string RepeatHeavySegment()
    {
        var repeated = "dup" + new string('a', 2040);
        return string.Join(' ', Enumerable.Repeat(repeated, 500)) + " afterduplicates";
    }

    [Test]
    public async Task Search_WhenManyDuplicateTokensPrecedeMarker_ShouldStillFindTheMarker()
    {
        var owner = await OwnerAsync("dup-marker");
        await AgentTestRecordings.UploadAsync(owner.Http, "Dupes", [new SegmentInput(0, 3000, RepeatHeavySegment())]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        (await HitCountAsync(agent, "afterduplicates")).ShouldBe(1);
    }

    private static async Task<int> HitCountAsync(McpTestClient agent, string query)
    {
        var (isError, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query });
        isError.ShouldBeFalse();
        return json.GetProperty("hits").GetArrayLength();
    }

    private async Task<(HttpClient Http, string Email)> OwnerAsync(string name)
    {
        var email = $"fts-dup-{name}@example.test";
        await TestUsers.ApprovedAsync(email);
        return (ClientFor(email), email);
    }
}