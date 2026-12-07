using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using ScribeWorks.WebApi.Features.Ai.Waiting;
using ScribeWorks.WebApi.Features.Cleanup;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Tests.Cleanup.Pipeline;

namespace ScribeWorks.WebApi.Tests.Ai.Waiting;

[TestFixture]
public class CleanupRecoveryTests : PipelineFixture
{
    private WaitingRecovery Recovery => Factory.Services.GetServices<IHostedService>().OfType<WaitingRecovery>().Single();

    [Test]
    public async Task Enqueue_WhenWaiting_ShouldQueueAndClearTheWaitFields()
    {
        var id = await WaitingAsync();

        Engine.Hold();

        await Queue.EnqueueAsync(new CleanupJob(id, CleanupJobReason.Requested, CleanupMode.Polished));
        await Engine.WaitStartedAsync();

        var row = (await Seed.ReadAsync(id))!;
        row.State.ShouldBe(CleanTranscriptState.Running);
        row.WaitingForProviderId.ShouldBeNull();
        row.RetryAt.ShouldBeNull();
        Engine.Inputs.ShouldHaveSingleItem().Mode.ShouldBe(CleanupMode.Polished);
        Engine.Release();
        await Work.WhenIdleAsync();
    }

    [Test]
    public async Task Recovery_WhenRetryAtReached_ShouldRequeueWaitingJobs()
    {
        var due = await WaitingAsync();
        Clock.Advance(TimeSpan.FromMinutes(2));
        var later = await WaitingAsync();

        await Recovery.RunOnceAsync(CancellationToken.None);
        await Work.WhenIdleAsync();
        Engine.Inputs.ShouldBeEmpty();
        (await Seed.ReadAsync(due))!.State.ShouldBe(CleanTranscriptState.Waiting);

        Clock.Advance(TimeSpan.FromMinutes(3));
        await Recovery.RunOnceAsync(CancellationToken.None);
        await Work.WhenIdleAsync();

        var ran = Engine.Inputs.ShouldHaveSingleItem();
        ran.Mode.ShouldBe(CleanupMode.Polished);
        var requeued = (await Seed.ReadAsync(due))!;
        requeued.State.ShouldBe(CleanTranscriptState.Ready);
        requeued.RetryAt.ShouldBeNull();
        (await Seed.ReadAsync(later))!.State.ShouldBe(CleanTranscriptState.Waiting);
    }

    private async Task<Guid> WaitingAsync()
    {
        var id = await RecordingAsync(2);
        var retryAt = Clock.GetUtcNow() + TimeSpan.FromMinutes(5);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Waiting, t =>
        {
            t.RequestedMode = CleanupMode.Polished;
            t.WaitingForProviderId = Guid.NewGuid();
            t.RetryAt = retryAt;
        });
        return id;
    }
}
