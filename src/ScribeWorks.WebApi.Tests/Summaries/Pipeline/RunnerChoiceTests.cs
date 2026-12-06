using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Templates;

namespace ScribeWorks.WebApi.Tests.Summaries.Pipeline;

// Which template a job uses: a requested one, the person's fixed one, Detect, or the server's default (D6, D16).
[TestFixture]
public class RunnerChoiceTests : RunnerFixture
{
    [Test]
    public async Task Run_WhenDetectUnder60_ShouldUseGeneralAndOfferTopTwo()
    {
        var (id, _) = await QueuedAsync();
        Detector.Result = new DetectResult(Id(BuiltInTemplates.MEETING), 48, Id(BuiltInTemplates.ONE_ON_ONE), 41, 0, 9_000);

        await RunAsync(id);

        var snapshot = (await Probe.ReadAsync(id))!;
        Engine.LastTemplate!.Name.ShouldBe("General");
        snapshot.Summary.State.ShouldBe(SummaryState.Ready);
        snapshot.Summary.NotSure.ShouldBeTrue();
        snapshot.Summary.Detected.ShouldBeFalse();
        snapshot.Summary.DetectConfidence.ShouldBe(48);
        snapshot.Summary.DetectTopTemplateId.ShouldBe(Id(BuiltInTemplates.MEETING));
        snapshot.Summary.DetectTopTemplateName.ShouldBe("Meeting");
        snapshot.Summary.RunnerUpTemplateId.ShouldBe(Id(BuiltInTemplates.ONE_ON_ONE));
        snapshot.Summary.RunnerUpTemplateName.ShouldBe("1:1");
        snapshot.Summary.RunnerUpConfidence.ShouldBe(41);
        snapshot.Current!.TemplateName.ShouldBe("General");
        snapshot.Current.Detected.ShouldBeFalse();
    }

    [Test]
    public async Task Run_WhenDetectSure_ShouldUseItAndSayDetected()
    {
        var (id, _) = await QueuedAsync();
        Detector.Result = new DetectResult(Id(BuiltInTemplates.LECTURE), 92, Id(BuiltInTemplates.MEETING), 5, 0, 9_000);

        await RunAsync(id);

        var snapshot = (await Probe.ReadAsync(id))!;
        Engine.LastTemplate!.Name.ShouldBe("Lecture");
        Detector.LastCandidates.Select(c => c.Name).ShouldNotContain("General");
        snapshot.Summary.Detected.ShouldBeTrue();
        snapshot.Summary.NotSure.ShouldBeFalse();
        snapshot.Summary.DetectConfidence.ShouldBe(92);
        snapshot.Summary.DetectTopTemplateId.ShouldBeNull();
        snapshot.Summary.DetectTopTemplateName.ShouldBeNull();
        snapshot.Summary.SampleToMs.ShouldBe(9_000);
        snapshot.Current!.Detected.ShouldBeTrue();
    }

    [Test]
    public async Task Run_WhenFixedTemplate_ShouldSkipDetect()
    {
        var (id, _) = await QueuedAsync(mode: "fixed", fixedKey: BuiltInTemplates.INTERVIEW);

        await RunAsync(id);

        Detector.Calls.ShouldBe(0);
        Engine.LastTemplate!.Name.ShouldBe("Interview");
        (await Probe.ReadAsync(id))!.Summary.Detected.ShouldBeFalse();
    }

    [Test]
    public async Task Run_WhenNoChoice_ShouldUseServerDefault()
    {
        Settings.Setup = FakeLlmSettings.Default() with { DefaultMode = SummaryMode.Fixed, DefaultTemplateId = Id(BuiltInTemplates.LECTURE) };
        var (id, _) = await QueuedAsync();

        await RunAsync(id);

        Detector.Calls.ShouldBe(0);
        Engine.LastTemplate!.Name.ShouldBe("Lecture");
    }

    [Test]
    public async Task Run_WhenTemplateRequested_ShouldWinOverTheMode()
    {
        var (id, _) = await QueuedAsync(new SummarySpec { Reason = SummaryJobReason.Requested, RequestedTemplateId = Id(BuiltInTemplates.VOICE_NOTE) });

        await RunAsync(id);

        Detector.Calls.ShouldBe(0);
        Engine.LastTemplate!.Name.ShouldBe("Voice note");
    }

    [Test]
    public async Task Run_WhenRequestedTemplateIsGone_ShouldFailInPlainWords()
    {
        var (id, _) = await QueuedAsync(new SummarySpec { Reason = SummaryJobReason.Requested, RequestedTemplateId = Guid.NewGuid() });

        await RunAsync(id);

        var snapshot = (await Probe.ReadAsync(id))!;
        snapshot.Summary.State.ShouldBe(SummaryState.Failed);
        snapshot.Summary.Error.ShouldBe("The template picked for this summary isn't available any more. Pick another.");
        Engine.Calls.ShouldBe(0);
    }

    [Test]
    public async Task Run_WhenDetectTimesOutTwice_ShouldTryAgainAndSucceed()
    {
        var (id, _) = await QueuedAsync();
        Detector.FailTimes = 2;
        Detector.Result = new DetectResult(Id(BuiltInTemplates.MEETING), 80, null, null, 0, 9_000);

        await RunAsync(id);

        Detector.Calls.ShouldBe(3);
        (await Probe.ReadAsync(id))!.Summary.State.ShouldBe(SummaryState.Ready);
    }

    [Test]
    public async Task Run_WhenDetectFailsThrice_ShouldFailWithTheReason()
    {
        var (id, _) = await QueuedAsync();
        Detector.FailTimes = 3;

        await RunAsync(id);

        var snapshot = (await Probe.ReadAsync(id))!;
        Detector.Calls.ShouldBe(3);
        snapshot.Summary.State.ShouldBe(SummaryState.Failed);
        snapshot.Summary.Error.ShouldBe("example.com did not answer.");
        Engine.Calls.ShouldBe(0);
    }

    [Test]
    public async Task Run_WhenNoEndpoint_ShouldFailAsNotSetUp()
    {
        Settings.Setup = FakeLlmSettings.Default() with { Endpoint = null };
        var (id, _) = await QueuedAsync();

        await RunAsync(id);

        var snapshot = (await Probe.ReadAsync(id))!;
        snapshot.Summary.State.ShouldBe(SummaryState.Failed);
        snapshot.Summary.Error.ShouldBe("Summaries aren't set up on this server. An admin can add a language model in Settings.");
    }
}
