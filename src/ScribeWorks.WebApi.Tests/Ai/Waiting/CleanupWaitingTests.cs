using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Cleanup.Pipeline;

namespace ScribeWorks.WebApi.Tests.Ai.Waiting;

// D16: a clean-up whose provider is down holds instead of failing.
[TestFixture]
public class CleanupWaitingTests : PipelineFixture
{
    private static readonly Guid Provider = Guid.NewGuid();

    [Test]
    public async Task CleanupJob_WhenUnreachable_ShouldWait()
    {
        var id = await RecordingAsync(3);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Queued);
        Engine.Script = AllPartsFail(LlmFailureKind.Unreachable);

        await RunAsync(id);

        var row = (await Seed.ReadAsync(id))!;
        row.State.ShouldBe(CleanTranscriptState.Waiting);
        row.WaitingForProviderId.ShouldBe(Provider);
        row.RetryAt.ShouldBe(Clock.GetUtcNow() + TimeSpan.FromMinutes(5));
        row.FailureKind.ShouldBeNull();
    }

    [Test]
    public async Task CleanupJob_WhenBadResponse_ShouldFailAsToday()
    {
        var id = await RecordingAsync(3);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Queued);
        Engine.Script = AllPartsFail(LlmFailureKind.BadResponse);

        await RunAsync(id);

        var row = (await Seed.ReadAsync(id))!;
        row.State.ShouldBe(CleanTranscriptState.Failed);
        row.FailureKind.ShouldBe(LlmFailureKind.BadResponse);
        row.WaitingForProviderId.ShouldBeNull();
        row.RetryAt.ShouldBeNull();
    }

    [Test]
    public async Task CleanupJob_WhenModelGoneWithNoFallback_ShouldFail()
    {
        var id = await RecordingAsync(3);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Queued);
        Engine.Script = AllPartsFail(LlmFailureKind.ModelNotFound);

        await RunAsync(id);

        (await Seed.ReadAsync(id))!.State.ShouldBe(CleanTranscriptState.Failed);
    }

    private static Func<CleanupInput, CleanupOutput> AllPartsFail(LlmFailureKind kind) => input => new CleanupOutput(
        [.. input.Segments.Select(s => new CleanSegmentResult(s.Index, s.Text, false, true, []))],
        [new FailedPart(0, input.Segments[0].Index, input.Segments[^1].Index)],
        0, 0, 0, 0, input.Route.Primary, false, kind, Provider);
}
