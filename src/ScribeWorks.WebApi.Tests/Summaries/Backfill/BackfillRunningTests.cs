using ScribeWorks.WebApi.Features.Summaries.Data;

namespace ScribeWorks.WebApi.Tests.Summaries.Backfill;

// Its own fixture: the queued row it seeds keeps the backfill "running" for the rest of the fixture.
[TestFixture]
public class BackfillRunningTests : BackfillFixture
{
    private static readonly DateTimeOffset Day = new(2026, 11, 1, 9, 0, 0, TimeSpan.Zero);

    [Test]
    public async Task Status_WhenBackfillJobsQueued_ShouldBeRunningWithDone()
    {
        var finished = await UploadAsync(Day);
        var waiting = await UploadAsync(Day);
        await Seed.SummaryAsync(finished, new SummarySpec { Reason = SummaryJobReason.Backfill, Versions = [new SpecVersion("Done.")] });
        await Seed.SummaryAsync(waiting, new SummarySpec { State = SummaryState.Queued, Reason = SummaryJobReason.Backfill, Position = 1 });

        var status = await PostAsync(Client, "stop");

        status.Running.ShouldBeTrue();
        status.Done.ShouldBeGreaterThanOrEqualTo(1);
        status.Label.ShouldStartWith("Summarising ");
    }
}
