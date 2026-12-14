using ScribeWorks.AppCompat.Checks;

namespace ScribeWorks.AppCompat.Tests.Checks;

public class CheckRunnerTests
{
    private readonly StringWriter _output = new();

    [Test]
    public async Task Verbs_WhenOneCheckFails_ShouldStillRunTheRestAndReturn1()
    {
        var spec = new FakeCheck("spec", CheckResult.Passed);
        var api = new FakeCheck("api", CheckResult.Failed);
        var journeys = new FakeCheck("journeys", CheckResult.Passed);

        var exit = await new CheckRunner([spec, api, journeys], _output).RunAsync([], "/repo", CancellationToken.None);

        exit.ShouldBe(1);
        spec.Runs.Count.ShouldBe(1);
        spec.Runs[0].CheckOnly.ShouldBeTrue();
        api.Runs.Count.ShouldBe(1);
        journeys.Runs.Count.ShouldBe(1);
    }

    [Test]
    public async Task Verbs_WhenOneCheckCouldNotRun_ShouldReturn2()
    {
        var checks = new[] { new FakeCheck("spec", CheckResult.Failed), new FakeCheck("api", CheckResult.CouldNotRun), new FakeCheck("journeys", CheckResult.Passed) };

        var exit = await new CheckRunner(checks, _output).RunAsync([], "/repo", CancellationToken.None);

        exit.ShouldBe(2);
    }

    [Test]
    public async Task Verbs_WhenACheckThrows_ShouldReturn2AndSayWhy()
    {
        var exit = await new CheckRunner([new ThrowingCheck()], _output).RunAsync(["api"], "/repo", CancellationToken.None);

        exit.ShouldBe(2);
        _output.ToString().ShouldContain("boom");
    }

    [Test]
    public async Task Verbs_WhenVerbIsUnknown_ShouldReturn2AndListTheVerbs()
    {
        var checks = new[] { new FakeCheck("spec", CheckResult.Passed), new FakeCheck("api", CheckResult.Passed) };

        var exit = await new CheckRunner(checks, _output).RunAsync(["nope"], "/repo", CancellationToken.None);

        exit.ShouldBe(2);
        _output.ToString().ShouldContain("api, spec");
        checks.ShouldAllBe(c => c.Runs.Count == 0);
    }

    [Test]
    public async Task Verbs_WhenOptionsAreGiven_ShouldPassThemToTheCheck()
    {
        var journeys = new FakeCheck("journeys", CheckResult.Passed);

        await new CheckRunner([journeys], _output).RunAsync(["journeys", "--server", "http://localhost:1234", "--old-servers"], "/repo", CancellationToken.None);

        journeys.Runs[0].Server.ShouldBe(new Uri("http://localhost:1234"));
        journeys.Runs[0].OldServers.ShouldBeTrue();
        journeys.Runs[0].RepositoryRoot.ShouldBe("/repo");
    }

    [Test]
    public async Task Verbs_WhenOptionIsUnknown_ShouldReturn2()
    {
        var exit = await new CheckRunner([new FakeCheck("spec", CheckResult.Passed)], _output).RunAsync(["spec", "--wat"], "/repo", CancellationToken.None);

        exit.ShouldBe(2);
    }

    private sealed class ThrowingCheck : ICheck
    {
        public string Verb => "api";

        public Task<CheckResult> RunAsync(CheckOptions options, CancellationToken ct) => throw new InvalidOperationException("boom");
    }
}
