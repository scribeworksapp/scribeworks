using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Templates;

namespace ScribeWorks.WebApi.Tests.Summaries.Pipeline;

// What a finished or failed job leaves behind: versions, and the one that is current (D4, D19, S16).
[TestFixture]
public class RunnerVersionTests : RunnerFixture
{
    [Test]
    public async Task Run_WhenOk_ShouldStoreVersionWithTemplateVersionModelAndHost()
    {
        var (id, _) = await QueuedAsync(mode: "fixed", fixedKey: BuiltInTemplates.MEETING);

        await RunAsync(id);

        var snapshot = (await Probe.ReadAsync(id))!;
        snapshot.Summary.State.ShouldBe(SummaryState.Ready);
        snapshot.Summary.CurrentVersionNumber.ShouldBe(1);
        snapshot.Summary.Error.ShouldBeNull();
        snapshot.Summary.Position.ShouldBeNull();
        snapshot.Versions.Count.ShouldBe(1);
        var version = snapshot.Current!;
        version.Number.ShouldBe(1);
        version.Kind.ShouldBe(SummaryVersionKind.Generated);
        version.Markdown.ShouldBe("## Overview\nMade with Meeting.");
        version.TemplateId.ShouldBe(Id(BuiltInTemplates.MEETING));
        version.TemplateName.ShouldBe("Meeting");
        version.TemplateVersion.ShouldBe(VersionOf(BuiltInTemplates.MEETING));
        version.Model.ShouldBe("test-model");
        version.Host.ShouldBe("example.com");
        version.Parts.ShouldBe(1);
        snapshot.Parts.ShouldBeEmpty();
    }

    [Test]
    public async Task Run_WhenEngineProposesATitle_ShouldStoreItOnTheVersion()
    {
        Engine.SuggestedTitle = "Roadmap and Android beta";
        var (id, _) = await QueuedAsync(mode: "fixed", fixedKey: BuiltInTemplates.MEETING);

        await RunAsync(id);

        (await Probe.ReadAsync(id))!.Current!.SuggestedTitle.ShouldBe("Roadmap and Android beta");
    }

    [Test]
    public async Task Run_WhenAPersonAsked_ShouldMarkTheVersionTheirs()
    {
        var asker = Guid.NewGuid();
        var (id, _) = await QueuedAsync(new SummarySpec { Reason = SummaryJobReason.Requested, RequestedTemplateId = Id(BuiltInTemplates.INTERVIEW), RequestedByUserId = asker });

        await RunAsync(id);

        (await Probe.ReadAsync(id))!.Current!.ByUserId.ShouldBe(asker);
    }

    [Test]
    public async Task Run_WhenNobodyAsked_ShouldLeaveVersionByEmpty()
    {
        var (id, _) = await QueuedAsync(mode: "fixed", fixedKey: BuiltInTemplates.MEETING);

        await RunAsync(id);

        (await Probe.ReadAsync(id))!.Current!.ByUserId.ShouldBeNull();
    }

    [Test]
    public async Task Regenerate_WhenItSucceeds_ShouldAddAVersionAndMakeItCurrent()
    {
        var (id, _) = await QueuedAsync(new SummarySpec
        {
            Reason = SummaryJobReason.Requested,
            RequestedTemplateId = Id(BuiltInTemplates.INTERVIEW),
            Versions = [new SpecVersion("## Overview\nMy edit.", SummaryVersionKind.Edited)],
        });

        await RunAsync(id);

        var snapshot = (await Probe.ReadAsync(id))!;
        snapshot.Versions.Count.ShouldBe(2);
        snapshot.Summary.CurrentVersionNumber.ShouldBe(2);
        snapshot.Summary.LatestVersionNumber.ShouldBe(2);
        snapshot.Versions[0].Markdown.ShouldBe("## Overview\nMy edit.");
        snapshot.Current!.TemplateName.ShouldBe("Interview");
    }

    [Test]
    public async Task Regenerate_WhenItFails_ShouldKeepCurrentVersion()
    {
        Engine.FailAtPart = 0;
        var (id, _) = await QueuedAsync(new SummarySpec
        {
            Reason = SummaryJobReason.Requested,
            RequestedTemplateId = Id(BuiltInTemplates.INTERVIEW),
            Versions = [new SpecVersion("## Overview\nThe one to keep.")],
        });

        await RunAsync(id);

        var snapshot = (await Probe.ReadAsync(id))!;
        snapshot.Summary.State.ShouldBe(SummaryState.Failed);
        snapshot.Summary.Error.ShouldBe("Part 1 of 1 failed: example.com did not answer.");
        snapshot.Summary.CurrentVersionNumber.ShouldBe(1);
        snapshot.Summary.LatestVersionNumber.ShouldBe(1);
        snapshot.Versions.Count.ShouldBe(1);
        snapshot.Current!.Markdown.ShouldBe("## Overview\nThe one to keep.");
    }

    [Test]
    public async Task Run_WhenNoSummaryRow_ShouldDoNothing()
    {
        await RunAsync(Guid.NewGuid());

        Engine.Calls.ShouldBe(0);
    }
}
