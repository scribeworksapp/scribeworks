using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Tests.Support;
using ScribeWorks.WebApi.Features.Recordings.Contracts;

namespace ScribeWorks.WebApi.Tests.Agents.Data;

// The transcript search table (D15). Uploads go through the public API, and the table is read only here.
[TestFixture]
[SqliteOnly("Reads SQLite fts5 table RecordingSegmentsFts directly.")]
public class FtsTests : AgentsDataFixture
{
    [Test]
    public async Task Fts_WhenSegmentsAreUploaded_ShouldFindTheirText()
    {
        var id = await AgentTestRecordings.UploadAsync(
            Client,
            "Weekly sync",
            [new SegmentInput(0, 4000, "We should ship the café menu."), new SegmentInput(4000, 9000, "Budget is next quarter.")]);

        var cafe = await MatchAsync("cafe");
        var budget = await MatchAsync("budget");

        cafe.ShouldBe([(id, 0L, "We should ship the café menu.")]);
        budget.ShouldBe([(id, 4000L, "Budget is next quarter.")]);
        (await MatchAsync("zebra")).ShouldBeEmpty();
    }

    private Task<List<(Guid RecordingId, long StartMs, string Text)>> MatchAsync(string query)
        => AgentConnectionsHelper.InScopeAsync(this, async services =>
        {
            var db = (AppDbContext)services.GetService(typeof(AppDbContext))!;
            var rows = await db.Database
                .SqlQuery<FtsRow>($"SELECT \"RecordingId\", \"StartMs\", \"Text\" FROM \"RecordingSegmentsFts\" WHERE \"RecordingSegmentsFts\" MATCH {query}")
                .ToListAsync();
            return rows.Select(r => (r.RecordingId, r.StartMs, r.Text)).ToList();
        });

    private sealed record FtsRow(Guid RecordingId, long StartMs, string Text);
}
