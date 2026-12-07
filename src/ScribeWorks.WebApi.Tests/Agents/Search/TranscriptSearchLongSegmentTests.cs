using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Agents.Mcp;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Agents.Search;

// Long segments use their own SQLite file so FTS5 corpus statistics do not affect ranking tests in TranscriptSearchFtsParityTests.
[TestFixture]
[CancelAfter(300000)]
public class TranscriptSearchLongSegmentTests : RecordingsFixture
{
    [Test]
    public async Task Search_WhenWordIsAtPosition16383_ShouldBeFindable()
    {
        var owner = await OwnerAsync("word-16383");
        var text = SegmentWithNthWord(16383, "marker16383");
        await AgentTestRecordings.UploadAsync(owner.Http, "Late 16383", [new SegmentInput(0, 3000, text)]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        (await HitCountAsync(agent, "marker16383")).ShouldBe(1);
    }

    [Test]
    public async Task Search_WhenWordIsAtPosition16384_ShouldBeFindable()
    {
        var owner = await OwnerAsync("word-16384");
        var text = SegmentWithNthWord(16384, "marker16384");
        await AgentTestRecordings.UploadAsync(owner.Http, "Late 16384", [new SegmentInput(0, 3000, text)]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        (await HitCountAsync(agent, "marker16384")).ShouldBe(1);
    }

    [Test]
    public async Task Search_WhenWordIsAtPosition20000_ShouldBeFindable()
    {
        var owner = await OwnerAsync("word-20000");
        var text = SegmentWithNthWord(20000, "marker20000");
        await AgentTestRecordings.UploadAsync(owner.Http, "Late 20000", [new SegmentInput(0, 3000, text)]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        (await HitCountAsync(agent, "marker20000")).ShouldBe(1);
    }

    private static string SegmentWithNthWord(int wordPosition, string marker)
    {
        var pads = wordPosition <= 1
            ? string.Empty
            : string.Join(' ', Enumerable.Range(1, wordPosition - 1).Select(i => $"p{i}"));
        return string.IsNullOrEmpty(pads) ? marker : $"{pads} {marker}";
    }

    private static async Task<int> HitCountAsync(McpTestClient agent, string query)
    {
        var (isError, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query });
        isError.ShouldBeFalse();
        return json.GetProperty("hits").GetArrayLength();
    }

    private async Task<(HttpClient Http, string Email)> OwnerAsync(string name)
    {
        var email = $"fts-long-{name}@example.test";
        await TestUsers.ApprovedAsync(email);
        return (ClientFor(email), email);
    }
}