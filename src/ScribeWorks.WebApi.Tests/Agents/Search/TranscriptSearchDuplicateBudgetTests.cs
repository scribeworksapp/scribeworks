using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Agents.Mcp;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Agents.Search;

[TestFixture]
[CancelAfter(180000)]
public class TranscriptSearchDuplicateBudgetTests : RecordingsFixture
{
    public static IEnumerable<TestCaseData> HeavyDuplicateSegments()
    {
        yield return new TestCaseData(
            SearchHeavySegmentBuilders.RepeatedToken(500, "dup" + new string('a', 2040), "afterduplicates"),
            "afterduplicates").SetName("FiveHundredRepeats");
        yield return new TestCaseData(
            SearchHeavySegmentBuilders.RepeatedToken(514, new string('a', 2046), "m514end"),
            "m514end").SetName("FiveFourteenLongRepeats");
        yield return new TestCaseData(
            SearchHeavySegmentBuilders.SeveralRepeatedLongTokens(5, 300, "multimarker"),
            "multimarker").SetName("SeveralTokensRepeated");
        yield return new TestCaseData(
            SearchHeavySegmentBuilders.DistinctPlusRepeats(550, 300, "mixmarker"),
            "mixmarker").SetName("DistinctPlusRepeats");
        yield return new TestCaseData(
            SearchHeavySegmentBuilders.RepeatedToken(20_000, "same", "finalmarker"),
            "finalmarker").SetName("TwentyThousandRepeatsPastClamp");
    }

    [TestCaseSource(nameof(HeavyDuplicateSegments))]
    public async Task Search_WhenHeavyDuplicatesPrecedeMarker_ShouldFindMarkerOnTriggerWrite(string segment, string marker)
    {
        var owner = await OwnerAsync($"dup-{marker}");
        await AgentTestRecordings.UploadAsync(owner.Http, "Dupes", [new SegmentInput(0, 3000, segment)]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        (await HitCountAsync(agent, marker)).ShouldBe(1);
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