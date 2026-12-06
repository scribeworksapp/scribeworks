using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Agents.Mcp;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Recordings;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Agents.Search;

[TestFixture]
[RequiresTestPostgres]
[CancelAfter(120000)]
public class PostgresSearchTests : RecordingsFixture
{
    [SetUp]
    public void RequirePostgresMode()
    {
        if (!TestPostgresDatabases.IsEnabled)
        {
            Assert.Ignore($"{TestPostgresDatabases.TestDbSetting}=postgres is required for this fixture.");
        }
    }

    [Test]
    public async Task PostgresSearch_WhenSegmentEdited_ShouldFindTheNewTextNotTheOld()
    {
        var owner = await OwnerAsync("segment-edit");
        var id = await AgentTestRecordings.UploadAsync(owner.Http, "Edit me", [new SegmentInput(0, 3000, "Original wording.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var (_, before) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "original" });
        before.GetProperty("hits").GetArrayLength().ShouldBe(1);

        await AgentConnectionsHelper.InScopeAsync(this, async services =>
        {
            var db = services.GetRequiredService<ScribeWorks.WebApi.Data.AppDbContext>();
            var segment = db.RecordingSegments.Single(s => s.RecordingId == id);
            segment.Text = "Revised conclusion.";
            await db.SaveChangesAsync();
            return 0;
        });

        var (_, afterOld) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "original" });
        afterOld.GetProperty("hits").GetArrayLength().ShouldBe(0);

        var (_, afterNew) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "revised" });
        afterNew.GetProperty("hits").GetArrayLength().ShouldBe(1);
        afterNew.GetProperty("hits")[0].GetProperty("line").GetProperty("text").GetString().ShouldBe("Revised conclusion.");
    }

    private async Task<(HttpClient Http, string Email)> OwnerAsync(string name)
    {
        var email = $"pg-search-{name}@example.test";
        await TestUsers.ApprovedAsync(email);
        return (ClientFor(email), email);
    }
}