using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Waiting;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Tests.Summaries;
using ScribeWorks.WebApi.Tests.Summaries.Pipeline;

namespace ScribeWorks.WebApi.Tests.Ai.Waiting;

[TestFixture]
public class SummaryRecoveryTests : QueueFixture
{
    private WaitingRecovery Recovery => Factory.Services.GetServices<IHostedService>().OfType<WaitingRecovery>().Single();

    [Test]
    public async Task Enqueue_WhenWaiting_ShouldQueueAndClearTheWaitFields()
    {
        var id = await WaitingAsync();
        Runner.Hold();

        await Queue.EnqueueAsync(new SummaryJob(id, Features.Summaries.SummaryJobReason.Requested));
        await Runner.NextStartedAsync();

        var summary = (await Probe.ReadAsync(id))!.Summary;
        summary.State.ShouldBe(SummaryState.Queued);
        summary.WaitingForProviderId.ShouldBeNull();
        summary.RetryAt.ShouldBeNull();
        Runner.Release();
        await WhenIdleAsync();
    }

    [Test]
    public async Task Recovery_WhenRetryAtReached_ShouldRequeueWaitingJobs()
    {
        var due = await WaitingAsync();
        Clock.Advance(TimeSpan.FromMinutes(2));
        var later = await WaitingAsync();

        await Recovery.RunOnceAsync(CancellationToken.None);
        await WhenIdleAsync();
        Runner.Calls.ShouldBeEmpty();

        Clock.Advance(TimeSpan.FromMinutes(3));
        await Recovery.RunOnceAsync(CancellationToken.None);
        await WhenIdleAsync();

        Runner.Calls.ShouldBe([due]);
        (await Probe.ReadAsync(due))!.Summary.State.ShouldBe(SummaryState.Ready);
        (await Probe.ReadAsync(later))!.Summary.State.ShouldBe(SummaryState.Waiting);
    }

    // A recording whose summary holds for a provider and retries in 5 minutes.
    private async Task<Guid> WaitingAsync()
    {
        Settings.Setup = Settings.Setup with { AutoSummarise = false };
        var id = await UploadAsync();
        await new SummarySeed(Factory.Services, Clock).SummaryAsync(id, new SummarySpec { State = SummaryState.Waiting, Reason = Features.Summaries.Data.SummaryJobReason.Requested });
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var summary = await db.Summaries.SingleAsync(s => s.RecordingId == id);
        summary.WaitingForProviderId = Guid.NewGuid();
        summary.RetryAt = Clock.GetUtcNow() + TimeSpan.FromMinutes(5);
        await db.SaveChangesAsync();
        return id;
    }
}
