using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Pipeline;

namespace ScribeWorks.WebApi.Tests.Summaries.Pipeline;

[TestFixture]
public class QueueRunTests : QueueFixture
{
    [Test]
    public async Task Run_ShouldProcessOneJobAtATime()
    {
        Settings.Setup = FakeLlmSettings.Ready() with { AutoSummarise = false };
        var first = await UploadAsync();
        var second = await UploadAsync();
        var third = await UploadAsync();
        Runner.Hold();

        foreach (var id in new[] { first, second, third })
        {
            Clock.Advance(TimeSpan.FromSeconds(1));
            await Queue.EnqueueAsync(new(id, Features.Summaries.SummaryJobReason.Requested));
        }
        (await Runner.NextStartedAsync()).ShouldBe(first);

        // The first is running: it has no place in line, the others wait behind it.
        (await Probe.ReadAsync(first))!.Summary.Position.ShouldBeNull();
        (await Probe.ReadAsync(second))!.Summary.Position.ShouldBe(2);
        (await Probe.ReadAsync(third))!.Summary.Position.ShouldBe(3);

        Runner.Release();
        await WhenIdleAsync();

        Runner.Calls.ShouldBe([first, second, third]);
        Runner.MaxConcurrent.ShouldBe(1);
    }

    [Test]
    public async Task CancelBackfill_ShouldDropOnlyBackfillJobs()
    {
        Settings.Setup = FakeLlmSettings.Ready() with { AutoSummarise = false };
        var running = await UploadAsync();
        var backfillA = await UploadAsync();
        var requested = await UploadAsync();
        var backfillB = await UploadAsync();
        Runner.Hold();

        await Queue.EnqueueAsync(new(running, Features.Summaries.SummaryJobReason.Requested));
        (await Runner.NextStartedAsync()).ShouldBe(running);
        Clock.Advance(TimeSpan.FromSeconds(1));
        await Queue.EnqueueAsync(new(backfillA, Features.Summaries.SummaryJobReason.Backfill));
        Clock.Advance(TimeSpan.FromSeconds(1));
        await Queue.EnqueueAsync(new(requested, Features.Summaries.SummaryJobReason.Requested));
        Clock.Advance(TimeSpan.FromSeconds(1));
        await Queue.EnqueueAsync(new(backfillB, Features.Summaries.SummaryJobReason.Backfill));

        await Queue.CancelBackfillAsync();

        (await Probe.ReadAsync(backfillA)).ShouldBeNull();
        (await Probe.ReadAsync(backfillB)).ShouldBeNull();
        (await Probe.ReadAsync(requested))!.Summary.Position.ShouldBe(2);
        Runner.Release();
        await WhenIdleAsync();

        Runner.Calls.ShouldBe([running, requested]);
    }

    [Test]
    public async Task Runner_WhenItThrows_ShouldMarkFailedAndMoveOn()
    {
        Settings.Setup = FakeLlmSettings.Ready() with { AutoSummarise = false };
        var bad = await UploadAsync();
        var good = await UploadAsync();
        Runner.FailOn(bad);
        Runner.Hold();

        await Queue.EnqueueAsync(new(bad, Features.Summaries.SummaryJobReason.Requested));
        Clock.Advance(TimeSpan.FromSeconds(1));
        await Queue.EnqueueAsync(new(good, Features.Summaries.SummaryJobReason.Requested));
        Runner.Release();
        await WhenIdleAsync();

        Runner.Calls.ShouldBe([bad, good]);
        var failed = (await Probe.ReadAsync(bad))!.Summary;
        failed.State.ShouldBe(SummaryState.Failed);
        failed.Error.ShouldBe(SummaryWorker.FAILURE_TEXT);
        failed.Position.ShouldBeNull();
    }
}
