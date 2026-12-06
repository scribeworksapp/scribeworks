using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Templates;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Summaries;

// The seed and probe helpers round-trip, on a real host (so the schema is the migrated one, and every stub is registered).
[TestFixture]
public class SummarySeedTests : RecordingsFixture
{
    private SummarySeed _seed = null!;
    private SummaryProbe _probe = null!;

    [OneTimeSetUp]
    public void CreateHelpers()
    {
        _seed = new SummarySeed(Factory.Services, Clock);
        _probe = new SummaryProbe(Factory.Services);
    }

    [Test]
    public async Task SummarySeed_WhenReadyWithVersions_ShouldReadBackThroughProbe()
    {
        var id = await CreateAsync(Client, NewRequest("seed-ready"));

        await _seed.SummaryAsync(id, new SummarySpec
        {
            Versions = [new SpecVersion("## Overview\nOne.\n"), new SpecVersion("## Overview\nTwo.\n", SummaryVersionKind.Edited)],
            TemplateName = "Meeting",
            Detected = true,
            DetectConfidence = 92,
        });

        var read = (await _probe.ReadAsync(id))!;
        read.Summary.State.ShouldBe(SummaryState.Ready);
        read.Summary.CurrentVersionNumber.ShouldBe(2);
        read.Summary.LatestVersionNumber.ShouldBe(2);
        read.Versions.Select(v => v.Number).ShouldBe([1, 2]);
        read.Current!.Kind.ShouldBe(SummaryVersionKind.Edited);
        read.Current.Markdown.ShouldBe("## Overview\nTwo.\n");
        read.Summary.DetectConfidence.ShouldBe(92);
    }

    [Test]
    public async Task SummarySeed_WhenPartThreeOfFiveHasSavedNotes_ShouldReadBackStateAndParts()
    {
        var id = await CreateAsync(Client, NewRequest("seed-parts"));

        await _seed.SummaryAsync(id, new SummarySpec
        {
            State = SummaryState.Summarising,
            PartsDone = 2,
            PartsTotal = 5,
            PartNotes = ["notes one", "notes two"],
        });

        var read = (await _probe.ReadAsync(id))!;
        (read.Summary.State, read.Summary.PartsDone, read.Summary.PartsTotal).ShouldBe((SummaryState.Summarising, 2, 5));
        read.Summary.StartedAt.ShouldNotBeNull();
        read.Current.ShouldBeNull();
        read.Parts.Select(p => p.Notes).ShouldBe(["notes one", "notes two"]);
    }

    [Test]
    public async Task SummarySeed_WhenFailed_ShouldKeepErrorAndNoCurrentVersion()
    {
        var id = await CreateAsync(Client, NewRequest("seed-failed"));

        await _seed.SummaryAsync(id, new SummarySpec { State = SummaryState.Failed, Error = "The model's server didn't answer within 2 minutes." });

        var read = (await _probe.ReadAsync(id))!;
        read.Summary.State.ShouldBe(SummaryState.Failed);
        read.Summary.Error.ShouldBe("The model's server didn't answer within 2 minutes.");
        read.Summary.CurrentVersionNumber.ShouldBeNull();
    }

    [Test]
    public async Task SummarySeed_WhenBuiltInsAndPersonalTemplateWritten_ShouldWriteSevenDistinctRows()
    {
        var builtIns = await _seed.BuiltInsAsync();

        var personal = await _seed.TemplateAsync(new TemplateSpecRow("My debrief") { Scope = SummaryTemplateScope.Personal, Version = 3, Changed = true });

        builtIns.Keys.ShouldBe(BuiltInTemplates.All.Select(t => t.Key), ignoreOrder: true);
        builtIns.Values.Append(personal).Distinct().Count().ShouldBe(7);
    }

    [Test]
    public async Task Probe_WhenRecordingHasNoSummary_ShouldReturnNull()
    {
        var id = await CreateAsync(Client, NewRequest("seed-none"));

        (await _probe.ReadAsync(id)).ShouldBeNull();
    }
}
