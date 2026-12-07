using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using ScribeWorks.WebApi.Features.Cleanup;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Cleanup.Pipeline;
using ScribeWorks.WebApi.Tests.Ai.Kit;

namespace ScribeWorks.WebApi.Tests.Cleanup.Pipeline;

[TestFixture]
public class QueueTests : PipelineFixture
{
    [Test]
    public async Task Queue_WhenRequestedWithAnotherModeWhileQueued_ShouldUseTheNewMode()
    {
        var id = await RecordingAsync(2);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Queued, t => t.RequestedMode = CleanupMode.Light);

        await Queue.EnqueueAsync(new CleanupJob(id, CleanupJobReason.Requested, CleanupMode.Polished));
        await Queue.EnqueueAsync(new CleanupJob(id, CleanupJobReason.VocabularyChange));

        var row = (await Seed.ReadAsync(id))!;
        row.State.ShouldBe(CleanTranscriptState.Queued);
        row.RequestedMode.ShouldBe(CleanupMode.Polished);
        row.RerunRequested.ShouldBeFalse();
        Engine.Inputs.ShouldBeEmpty();
    }

    [Test]
    public async Task Queue_WhenRequestedWithNoModel_ShouldNotQueue()
    {
        var id = await RecordingAsync(2);
        await Ai.ClearTasksAsync();

        await Queue.EnqueueAsync(new CleanupJob(id, CleanupJobReason.Requested));
        await Queue.EnqueueAsync(new CleanupJob(id, CleanupJobReason.VocabularyChange));

        (await Seed.ReadAsync(id)).ShouldBeNull();
    }

    [Test]
    public async Task Queue_WhenVocabularyChangesWhileRunning_ShouldRunAgainAfter()
    {
        var id = await RecordingAsync(2);
        var term = await Seed.TermAsync(null, "Kubernetes", ["kubernetes"]);
        Engine.Hold();
        await Queue.EnqueueAsync(new CleanupJob(id, CleanupJobReason.Requested, CleanupMode.Polished));
        await Engine.WaitStartedAsync();

        await Queue.EnqueueAsync(new CleanupJob(id, CleanupJobReason.VocabularyChange, TriggerTermId: term));
        (await Seed.ReadAsync(id))!.RerunRequested.ShouldBeTrue();
        Engine.Release();
        await Work.WhenIdleAsync();

        Engine.Inputs.Count.ShouldBe(2);
        Engine.Inputs.ShouldAllBe(i => i.Mode == CleanupMode.Polished);
        var row = (await Seed.ReadAsync(id))!;
        row.State.ShouldBe(CleanTranscriptState.Ready);
        row.RerunRequested.ShouldBeFalse();
    }

    [Test]
    public async Task Queue_WhenRequestedForAFailedPart_ShouldRunOnlyThatPart()
    {
        var id = await RecordingAsync(4);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Partial, t => t.FailedParts = [new FailedPart(0, 2, 3)]);

        await Queue.EnqueueAsync(new CleanupJob(id, CleanupJobReason.Requested, PartIndex: 9));
        (await Seed.ReadAsync(id))!.State.ShouldBe(CleanTranscriptState.Partial);
        await Queue.EnqueueAsync(new CleanupJob(id, CleanupJobReason.Requested, PartIndex: 0));
        await Work.WhenIdleAsync();

        Engine.Inputs.Single().Segments.Select(s => s.Index).ShouldBe([2, 3]);
        (await Seed.ReadAsync(id))!.State.ShouldBe(CleanTranscriptState.Ready);
    }

    [Test]
    public async Task Recovery_WhenServerRestartsMidRun_ShouldRunTheJobAgain()
    {
        var id = await RecordingAsync(1);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Running);
        Engine.Script = input => new CleanupOutput([.. input.Segments.Select(s => new CleanSegmentResult(s.Index, "recovered", false, false, []))], [], 0, 0, 0, 0, input.Route.Primary, false);

        await new CleanupRecovery(Factory.Services.GetRequiredService<IServiceScopeFactory>(), Work, NullLogger<CleanupRecovery>.Instance).StartAsync(CancellationToken.None);
        await Work.WhenIdleAsync();

        // Other tests of this fixture leave queued rows behind, which recovery runs too, so this reads the recording's own result.
        (await Seed.ReadAsync(id))!.State.ShouldBe(CleanTranscriptState.Ready);
        (await Seed.ReadSegmentsAsync(id)).Select(s => s.Text).ShouldBe(["recovered"]);
    }
}
