using ScribeWorks.AppCompat.Checks;

namespace ScribeWorks.AppCompat.Tests.Journeys;

public class JourneysCheckTests
{
    [Test]
    public async Task Journeys_WhenAStepFails_ShouldReturn1AndNameTheStepAndBuilds()
    {
        using var harness = new JourneyHarness(new FakeJourneyServers(), ["0.0.2", "0.0.1"]);
        harness.Handler.Publish("app-v0.0.2", Scripts.Passing());
        harness.Handler.Publish("app-v0.0.1", Scripts.Failing("upload audio", "answered 400"));

        var result = await harness.RunAsync();

        result.ShouldBe(CheckResult.Failed);
        harness.Output.ShouldContain("step 'upload audio' failed");
        harness.Output.ShouldContain("for builds 0.0.1");
        harness.Output.ShouldContain("answered 400");
        harness.Output.ShouldContain("POST /api/x 400");
        harness.Servers.Running.ShouldBe(0);
    }

    [Test]
    public async Task Journeys_WhenTwoReleasesShareAFile_ShouldRunItOnce()
    {
        using var harness = new JourneyHarness(new FakeJourneyServers(), ["0.0.2", "0.0.1"]);
        harness.Handler.Publish("app-v0.0.2", Scripts.Passing());
        harness.Handler.Publish("app-v0.0.1", Scripts.Passing());

        var result = await harness.RunAsync();

        result.ShouldBe(CheckResult.Passed);
        harness.Runs.ShouldBe(1);
        harness.Output.ShouldContain("builds 0.0.2, 0.0.1");
    }

    [Test]
    public async Task Journeys_WhenTheCheckoutFileMatchesARelease_ShouldNameBothAndRunOnce()
    {
        using var harness = new JourneyHarness(new FakeJourneyServers(), ["0.0.1"]);
        harness.Handler.Publish("app-v0.0.1", Scripts.Passing());
        harness.BuildCheckoutFile(Scripts.Passing());

        var result = await harness.RunAsync();

        result.ShouldBe(CheckResult.Passed);
        harness.Output.ShouldContain("builds 0.0.1, this checkout");
    }

    [TestCase(Scripts.SILENT, "printed no report")]
    [TestCase(Scripts.HANGING, "did not finish")]
    public async Task Journeys_WhenReportIsMissingOrTimesOut_ShouldReturn2(string script, string expected)
    {
        using var harness = new JourneyHarness(new FakeJourneyServers(), ["0.0.1"], TimeSpan.FromSeconds(1));
        harness.Handler.Publish("app-v0.0.1", script);

        var result = await harness.RunAsync();

        result.ShouldBe(CheckResult.CouldNotRun);
        harness.Output.ShouldContain(expected);
    }

    [Test]
    public async Task Journeys_WhenAssetIsMissing_ShouldListTheReleaseAndCarryOn()
    {
        using var harness = new JourneyHarness(new FakeJourneyServers(), ["0.0.2", "0.0.1"]);
        harness.Handler.Publish("app-v0.0.2", Scripts.Passing());

        var result = await harness.RunAsync();

        result.ShouldBe(CheckResult.Passed);
        harness.Output.ShouldContain("no journey file for 0.0.1");
        harness.Runs.ShouldBe(1);
    }

    [Test]
    public async Task Journeys_WhenNoFileRan_ShouldReturn2AndSayHowToBuildOne()
    {
        using var harness = new JourneyHarness(new FakeJourneyServers(), ["0.0.1"]);

        var result = await harness.RunAsync();

        result.ShouldBe(CheckResult.CouldNotRun);
        harness.Output.ShouldContain("pnpm journey:build");
        harness.Servers.Started.ShouldBeEmpty();
    }

    [Test]
    public async Task Journeys_WhenProtocolIsUnknown_ShouldReturn2()
    {
        using var harness = new JourneyHarness(new FakeJourneyServers(), ["0.0.1"]);
        harness.Handler.Publish("app-v0.0.1", Scripts.WithProtocol(2));

        var result = await harness.RunAsync();

        result.ShouldBe(CheckResult.CouldNotRun);
        harness.Output.ShouldContain("protocol 2");
    }

    [Test]
    public async Task Journeys_WhenAFileWasDownloadedBefore_ShouldUseTheCache()
    {
        using var harness = new JourneyHarness(new FakeJourneyServers(), ["0.0.1"]);
        harness.Handler.Publish("app-v0.0.1", Scripts.Passing());
        await harness.RunAsync();
        harness.Handler.Retract("app-v0.0.1");

        var second = await harness.RunAsync();

        second.ShouldBe(CheckResult.Passed);
        harness.Runs.ShouldBe(2);
    }
}
