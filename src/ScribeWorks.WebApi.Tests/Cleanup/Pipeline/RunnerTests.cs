using ScribeWorks.WebApi.Features.Cleanup;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Tests.Cleanup.Pipeline;

[TestFixture]
public class RunnerTests : PipelineFixture
{
    [Test]
    public async Task Runner_WhenEngineSucceeds_ShouldStoreCleanSegmentsAndCounts()
    {
        var id = await RecordingAsync(3);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Queued, t => t.RequestedMode = CleanupMode.Polished);
        Engine.Script = input => new CleanupOutput(
            [.. input.Segments.Select(s => new CleanSegmentResult(s.Index, $"clean {s.Index}", s.Index == 1, false, []))], [], 7, 3, 2, 1, input.Route.Primary, false);

        await RunAsync(id);

        var row = (await Seed.ReadAsync(id))!;
        row.State.ShouldBe(CleanTranscriptState.Ready);
        row.Mode.ShouldBe(CleanupMode.Polished);
        row.ModelName.ShouldBe("test-model");
        row.CleanedAt.ShouldBe(Clock.GetUtcNow());
        (row.RemovedWords, row.Rewrites, row.VocabularyFixes, row.KeptRawCount).ShouldBe((7, 3, 2, 1));
        row.PartsDone.ShouldBe(1);
        row.PartsTotal.ShouldBe(1);
        var segments = await Seed.ReadSegmentsAsync(id);
        segments.Select(s => s.Text).ShouldBe(["clean 0", "clean 1", "clean 2"]);
        segments[1].ParagraphStart.ShouldBeTrue();
    }

    [Test]
    public async Task Runner_WhenAPartFails_ShouldBePartialAndKeepGoodParts()
    {
        var id = await RecordingAsync(4);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Queued);
        Engine.Script = input => new CleanupOutput(
            [.. input.Segments.Select(s => new CleanSegmentResult(s.Index, $"clean {s.Index}", false, false, []))],
            [new FailedPart(1, 2, 3)], 0, 0, 0, 0, input.Route.Primary, false, LlmFailureKind.TimedOut);

        await RunAsync(id);

        var row = (await Seed.ReadAsync(id))!;
        row.State.ShouldBe(CleanTranscriptState.Partial);
        row.FailedParts.ShouldBe([new FailedPart(1, 2, 3)]);
        row.FailureKind.ShouldBe(LlmFailureKind.TimedOut);
        (await Seed.ReadSegmentsAsync(id)).Select(s => s.Index).ShouldBe([0, 1]);
    }

    [Test]
    public async Task Runner_WhenRetryingAPart_ShouldReplaceOnlyThatPartsSegments()
    {
        var id = await RecordingAsync(4);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Partial, t => t.FailedParts = [new FailedPart(1, 2, 3)]);
        await Seed.SegmentsAsync(id, Old(0), Old(1), Old(2), Old(3));
        await RequeueAsync(id);
        Engine.Script = input => new CleanupOutput([.. input.Segments.Select(s => new CleanSegmentResult(s.Index, $"new {s.Index}", false, false, []))], [], 0, 0, 0, 0, input.Route.Primary, false);

        await RunAsync(id, partIndex: 1);

        Engine.Inputs.Single().Segments.Select(s => s.Index).ShouldBe([2, 3]);
        (await Seed.ReadSegmentsAsync(id)).Select(s => s.Text).ShouldBe(["old", "old", "new 2", "new 3"]);
        var row = (await Seed.ReadAsync(id))!;
        row.State.ShouldBe(CleanTranscriptState.Ready);
        row.FailedParts.ShouldBeEmpty();
    }

    [Test]
    public async Task Runner_ShouldReplaceVocabularyApplicationsForTheRecording()
    {
        var id = await RecordingAsync(2);
        var kept = await Seed.TermAsync(null, "Kubernetes", ["kubernetes"]);
        var stale = await Seed.TermAsync(null, "Grafana", ["grafana"]);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Queued);
        await Seed.ApplicationAsync(stale, id, 5);
        Engine.Script = input => new CleanupOutput(
            [
                new CleanSegmentResult(0, "Kubernetes and Kubernetes", false, false, [new CleanSegmentFix(0, 10, kept, "kubernetes", "Kubernetes", "server"), new CleanSegmentFix(15, 25, kept, "kubernetes", "Kubernetes", "server")]),
                new CleanSegmentResult(1, "Kubernetes", false, false, [new CleanSegmentFix(0, 10, kept, "kubernetes", "Kubernetes", "server")]),
            ], [], 0, 0, 3, 0, input.Route.Primary, false);

        await RunAsync(id);

        var applications = await ApplicationsAsync(id);
        applications.Select(a => (a.TermId, a.Count)).ShouldBe([(kept, 3)]);
        applications.Single().LastAppliedAt.ShouldBe(Clock.GetUtcNow());
    }

    [Test]
    public async Task Runner_WhenEveryPartFails_ShouldBeFailedWithTheFailureKindAndKeepTheOldMode()
    {
        var id = await RecordingAsync(2);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Ready, t => t.Mode = CleanupMode.Verbatim);
        await Seed.SegmentsAsync(id, Old(0), Old(1));
        await RequeueAsync(id, t => t.RequestedMode = CleanupMode.Polished);
        Engine.Script = input => new CleanupOutput([], [new FailedPart(0, 0, 1)], 0, 0, 0, 0, input.Route.Primary, false, LlmFailureKind.Unauthorized);

        await RunAsync(id);

        var row = (await Seed.ReadAsync(id))!;
        row.State.ShouldBe(CleanTranscriptState.Failed);
        row.FailureKind.ShouldBe(LlmFailureKind.Unauthorized);
        row.Mode.ShouldBe(CleanupMode.Verbatim);
        (await Seed.ReadSegmentsAsync(id)).Select(s => s.Text).ShouldBe(["old", "old"]);
    }

    [Test]
    public async Task Runner_WhenRecordingWasDeleted_ShouldDropTheJob()
    {
        var id = await RecordingAsync(2);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Queued);
        (await Client.DeleteAsync($"/api/recordings/{id}")).IsSuccessStatusCode.ShouldBeTrue();

        await RunAsync(id);

        (await Seed.ReadAsync(id)).ShouldBeNull();
        Engine.Inputs.ShouldBeEmpty();
    }

    [Test]
    public async Task Runner_ShouldSendRecordingChangedOnEveryStateChange()
    {
        var id = await RecordingAsync(2);
        var owner = await OwnerAsync();
        await Queue.EnqueueAsync(new CleanupJob(id, CleanupJobReason.Requested, CleanupMode.Light));
        await Work.WhenIdleAsync();

        var sent = Live.Sent.Where(s => s.Event is RecordingChanged c && c.RecordingId == id).ToList();
        sent.ShouldAllBe(s => s.UserId == owner);
        // Queued, Running, the finished part and Ready.
        sent.Count.ShouldBeGreaterThanOrEqualTo(4);
        (await Seed.ReadAsync(id))!.State.ShouldBe(CleanTranscriptState.Ready);
    }
}
