using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Templates;

namespace ScribeWorks.WebApi.Tests.Summaries.Pipeline;

// Part progress, the two automatic retries, and resuming after a failure (S10-S12).
[TestFixture]
public class RunnerPartsTests : RunnerFixture
{
    [Test]
    public async Task Run_WhenPart4FailsThrice_ShouldFailKeepingParts1To3()
    {
        Engine.Parts = 5;
        Engine.FailAtPart = 3;
        var (id, _) = await QueuedAsync(new SummarySpec { RequestedTemplateId = Id(BuiltInTemplates.LECTURE) });

        await RunAsync(id);

        var snapshot = (await Probe.ReadAsync(id))!;
        Engine.Calls.ShouldBe(3);
        snapshot.Summary.State.ShouldBe(SummaryState.Failed);
        snapshot.Summary.Error.ShouldBe("Part 4 of 5 failed: example.com did not answer. Parts 1 to 3 are kept.");
        snapshot.Summary.PartsDone.ShouldBe(3);
        snapshot.Summary.PartsTotal.ShouldBe(5);
        snapshot.Parts.Select(p => p.Notes).ShouldBe(["notes 0", "notes 1", "notes 2"]);
        snapshot.Versions.ShouldBeEmpty();
    }

    [Test]
    public async Task Run_WhenRetried_ShouldStartAtPart4()
    {
        Engine.Parts = 5;
        var (id, _) = await QueuedAsync(new SummarySpec
        {
            Reason = SummaryJobReason.Requested,
            RequestedTemplateId = Id(BuiltInTemplates.LECTURE),
            TemplateId = Id(BuiltInTemplates.LECTURE),
            TemplateName = "Lecture",
            TemplateVersion = VersionOf(BuiltInTemplates.LECTURE),
            PartsDone = 3,
            PartsTotal = 5,
            PartNotes = ["old 0", "old 1", "old 2"],
        });

        await RunAsync(id);

        var snapshot = (await Probe.ReadAsync(id))!;
        Engine.SavedNoteCounts.ShouldBe([3]);
        Engine.WrittenParts.ShouldBe([3, 4]);
        snapshot.Summary.State.ShouldBe(SummaryState.Ready);
        snapshot.Parts.ShouldBeEmpty();
        snapshot.Current!.Parts.ShouldBe(5);
    }

    [Test]
    public async Task Run_WhenAnotherTemplateIsPicked_ShouldNotReuseSavedParts()
    {
        Engine.Parts = 5;
        var (id, _) = await QueuedAsync(new SummarySpec
        {
            Reason = SummaryJobReason.Requested,
            RequestedTemplateId = Id(BuiltInTemplates.MEETING),
            TemplateId = Id(BuiltInTemplates.LECTURE),
            TemplateName = "Lecture",
            TemplateVersion = VersionOf(BuiltInTemplates.LECTURE),
            PartsDone = 3,
            PartsTotal = 5,
            PartNotes = ["old 0", "old 1", "old 2"],
        });

        await RunAsync(id);

        Engine.SavedNoteCounts.ShouldBe([0]);
        Engine.WrittenParts.ShouldBe([0, 1, 2, 3, 4]);
    }

    [Test]
    public async Task Run_WhenPart2KeepsFailing_ShouldGiveUpAfterThreeTries()
    {
        Engine.Parts = 4;
        Engine.FailAtPart = 1;
        var (id, _) = await QueuedAsync(new SummarySpec { RequestedTemplateId = Id(BuiltInTemplates.LECTURE) });

        await RunAsync(id);

        // Part 1 is given three tries and part 0 is kept.
        Engine.Calls.ShouldBe(3);
        (await Probe.ReadAsync(id))!.Summary.Error.ShouldBe("Part 2 of 4 failed: example.com did not answer. Part 1 is kept.");
    }

    [Test]
    public async Task Run_WhenManyParts_ShouldCombineAndCountThemAllDone()
    {
        Engine.Parts = 3;
        var (id, _) = await QueuedAsync(new SummarySpec { RequestedTemplateId = Id(BuiltInTemplates.LECTURE) });

        await RunAsync(id);

        var summary = (await Probe.ReadAsync(id))!.Summary;
        summary.State.ShouldBe(SummaryState.Ready);
        summary.PartsDone.ShouldBe(3);
        summary.PartsTotal.ShouldBe(3);
    }
}
