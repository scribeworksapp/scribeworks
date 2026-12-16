using ScribeWorks.AppCompat.Checks;

namespace ScribeWorks.AppCompat.Tests.Journeys;

public class OldServersTests
{
    private const string LATEST = "ghcr.io/owner/repo:latest";

    [Test]
    public async Task OldServers_WhenAStepFails_ShouldReturn1AndNameTheServer()
    {
        using var harness = new JourneyHarness(new FakeJourneyServers(), ["0.0.1"]);
        harness.BuildCheckoutFile(Scripts.Failing("list recordings", "answered 404"));

        var result = await harness.RunAsync(oldServers: true);

        result.ShouldBe(CheckResult.Failed);
        harness.Output.ShouldContain($"step 'list recordings' failed on image {LATEST}");
        harness.Servers.Running.ShouldBe(0);
    }

    [Test]
    public async Task OldServers_ShouldTellTheJourney()
    {
        using var harness = new JourneyHarness(new FakeJourneyServers(), ["0.0.1"]);
        harness.BuildCheckoutFile(Scripts.OlderAware());

        var result = await harness.RunAsync(oldServers: true);

        result.ShouldBe(CheckResult.Passed);
        harness.Output.ShouldContain(harness.CheckoutFile);
        harness.Output.ShouldContain("step 'upload' passed through olderServer");
    }

    [Test]
    public async Task OldServers_WhenImageIsMissing_ShouldUseTheNextNewerReleaseAndSaySo()
    {
        var servers = new FakeJourneyServers("ghcr.io/owner/repo:commit001");
        using var harness = new JourneyHarness(servers, ["0.0.3", "0.0.2", "0.0.1"]);
        harness.BuildCheckoutFile(Scripts.Passing());

        var result = await harness.RunAsync(oldServers: true);

        result.ShouldBe(CheckResult.Passed);
        servers.Started.ShouldBe([$"image {LATEST}", "image ghcr.io/owner/repo:commit002"]);
        harness.Output.ShouldContain("the image of app-v0.0.1 does not exist, so app-v0.0.2 is the oldest server used");
    }

    [Test]
    public async Task OldServers_WhenTheOldestTwoImagesAreMissing_ShouldNameTheOldestAndTheOneUsed()
    {
        var servers = new FakeJourneyServers("ghcr.io/owner/repo:commit001", "ghcr.io/owner/repo:commit002");
        using var harness = new JourneyHarness(servers, ["0.0.3", "0.0.2", "0.0.1"]);
        harness.BuildCheckoutFile(Scripts.Passing());

        var result = await harness.RunAsync(oldServers: true);

        result.ShouldBe(CheckResult.Passed);
        harness.Output.ShouldContain("the image of app-v0.0.1 does not exist, so app-v0.0.3 is the oldest server used");
        harness.Output.ShouldNotContain("app-v0.0.2 is the oldest server used");
    }

    [Test]
    public async Task OldServers_WhenNoReleaseHasAnImage_ShouldReturn2()
    {
        var servers = new FakeJourneyServers("ghcr.io/owner/repo:commit001");
        using var harness = new JourneyHarness(servers, ["0.0.1"]);
        harness.BuildCheckoutFile(Scripts.Passing());

        var result = await harness.RunAsync(oldServers: true);

        result.ShouldBe(CheckResult.CouldNotRun);
        harness.Output.ShouldNotContain("is the oldest server used");
    }

    [Test]
    public async Task OldServers_WhenThereAreNoReleases_ShouldUseLatestAlone()
    {
        var servers = new FakeJourneyServers();
        using var harness = new JourneyHarness(servers, []);
        harness.BuildCheckoutFile(Scripts.Passing());

        var result = await harness.RunAsync(oldServers: true);

        result.ShouldBe(CheckResult.Passed);
        servers.Started.ShouldBe([$"image {LATEST}"]);
        harness.Output.ShouldContain("latest is the only older server");
    }

    [Test]
    public async Task OldServers_WhenTheFileIsNotBuilt_ShouldReturn2AndSayHowToBuildOne()
    {
        using var harness = new JourneyHarness(new FakeJourneyServers(), ["0.0.1"]);

        var result = await harness.RunAsync(oldServers: true);

        result.ShouldBe(CheckResult.CouldNotRun);
        harness.Output.ShouldContain("pnpm journey:build");
    }
}
