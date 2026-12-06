using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Pipeline;

namespace ScribeWorks.WebApi.Tests.Summaries.Pipeline;

[TestFixture]
public class QueueRestartTests : QueueFixture
{
    [Test]
    public async Task Restart_WhenJobWasRunning_ShouldRequeueIt()
    {
        Settings.Setup = FakeLlmSettings.Ready() with { AutoSummarise = false };
        var running = await UploadAsync();
        var queued = await UploadAsync();
        var seed = new SummarySeed(Factory.Services, Clock);
        Clock.Advance(TimeSpan.FromMinutes(1));
        await seed.SummaryAsync(running, new SummarySpec { State = SummaryState.Summarising, PartsDone = 1, PartsTotal = 3, PartNotes = ["notes of part 1"] });
        Clock.Advance(TimeSpan.FromMinutes(1));
        await seed.SummaryAsync(queued, new SummarySpec { State = SummaryState.Queued, Position = 1 });

        // The same database, a fresh host: what a restart looks like.
        var runner = new FakeJobRunner();
        using var restarted = TestAppFactory.Create(DbPath, ADMIN_EMAIL, Clock, null, null, services => Swap(services, runner, Settings));
        await restarted.Services.GetRequiredService<SummaryWork>().WhenIdleAsync();

        runner.Calls.ShouldBe([running, queued]);
        var row = (await new SummaryProbe(restarted.Services).ReadAsync(running))!;
        row.Summary.State.ShouldBe(SummaryState.Ready);
        row.Summary.PartsDone.ShouldBe(1);
        row.Parts.Count.ShouldBe(1);
    }
}
