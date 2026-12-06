using ScribeWorks.WebApi.Features.Cleanup.Data;

namespace ScribeWorks.WebApi.Tests.Cleanup;

[TestFixture]
public class CleanupSeedRoundTripTests : CleanupFixture
{
    protected override bool RunsCleanupWorker => false;

    [Test]
    public async Task CleanupSeed_FailedPartsAndFixes_ShouldRoundTrip()
    {
        var id = await UploadAsync();
        var termId = Guid.NewGuid();
        var fix = new CleanSegmentFix(4, 14, termId, "cube ernetes", "Kubernetes", "mine");
        await Seed.TranscriptAsync(id, CleanTranscriptState.Partial);
        await Seed.SegmentsAsync(id, new CleanSegment { Index = 0, Text = "Use Kubernetes.", ParagraphStart = true, Fixes = [fix] });

        var transcript = (await Seed.ReadAsync(id))!;
        var segments = await Seed.ReadSegmentsAsync(id);

        transcript.FailedParts.ShouldBe([new FailedPart(2, 40, 59)]);
        segments.Single().Fixes.ShouldBe([fix]);
        segments.Single().ParagraphStart.ShouldBeTrue();
    }

    [TestCase(CleanTranscriptState.Queued)]
    [TestCase(CleanTranscriptState.Running)]
    [TestCase(CleanTranscriptState.Ready)]
    [TestCase(CleanTranscriptState.Partial)]
    [TestCase(CleanTranscriptState.Failed)]
    public async Task CleanupSeed_EveryState_ShouldBeWritten(CleanTranscriptState state)
    {
        var id = await UploadAsync();

        await Seed.TranscriptAsync(id, state);

        (await Seed.ReadAsync(id))!.State.ShouldBe(state);
    }
}
