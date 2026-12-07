using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Tests.Webhooks;

namespace ScribeWorks.WebApi.Tests.Cleanup.Pipeline;

// cleanup.ready: once per finished run, never for a failed one, and a run that queued a re-run leaves it to the re-run.
[TestFixture]
public class RunnerEventsTests : PipelineFixture
{
    private readonly CapturingRecordingEvents _events = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.RemoveAll<IRecordingEvents>();
        services.AddSingleton<IRecordingEvents>(_events);
    };

    private List<CapturingRecordingEvents.Raised> CleanupEventsOf(Guid recordingId)
        => [.. _events.All.Where(e => e.Type == EventTypes.CLEANUP_READY && e.RecordingId == recordingId)];

    [Test]
    public async Task Runner_WhenRunEndsReady_ShouldRaiseCleanupReadyOnceWithModeAndState()
    {
        var id = await RecordingAsync(2);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Queued, t => t.RequestedMode = CleanupMode.Polished);

        await RunAsync(id);

        var raised = CleanupEventsOf(id).ShouldHaveSingleItem();
        raised.OwnerId.ShouldBe(await OwnerAsync());
        raised.Data["mode"].ShouldBe("polished");
        raised.Data["state"].ShouldBe("ready");
    }

    [Test]
    public async Task Runner_WhenAPartFails_ShouldRaiseCleanupReadyAsPartial()
    {
        var id = await RecordingAsync(4);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Queued);
        Engine.Script = input => new CleanupOutput(
            [.. input.Segments.Select(s => new CleanSegmentResult(s.Index, $"clean {s.Index}", false, false, []))],
            [new FailedPart(1, 2, 3)], 0, 0, 0, 0, Features.Summaries.Llm.LlmFailureKind.TimedOut);

        await RunAsync(id);

        CleanupEventsOf(id).ShouldHaveSingleItem().Data["state"].ShouldBe("partial");
    }

    [Test]
    public async Task Runner_WhenTheRunFails_ShouldRaiseNothing()
    {
        var id = await RecordingAsync(2);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Queued);
        Engine.Script = input => new CleanupOutput([], [new FailedPart(0, 0, 1)], 0, 0, 0, 0, Features.Summaries.Llm.LlmFailureKind.Unauthorized);

        await RunAsync(id);

        (await Seed.ReadAsync(id))!.State.ShouldBe(CleanTranscriptState.Failed);
        CleanupEventsOf(id).ShouldBeEmpty();
    }

    [Test]
    public async Task Runner_WhenARerunWasRequested_ShouldRaiseOnlyWhenTheRerunFinishes()
    {
        var id = await RecordingAsync(2);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Queued, t => t.RerunRequested = true);

        await RunAsync(id);

        (await Seed.ReadAsync(id))!.State.ShouldBe(CleanTranscriptState.Queued);
        CleanupEventsOf(id).ShouldBeEmpty();
        await Work.WhenIdleAsync();
        CleanupEventsOf(id).ShouldHaveSingleItem();
    }
}
