using System.Diagnostics;
using ScribeWorks.AppCompat.Checks;
using ScribeWorks.AppCompat.Journeys;

namespace ScribeWorks.AppCompat.Tests.Journeys;

// These start a real server and cross a real socket.
public class RealServerTests
{
    // Exchanges the sign-in code for a session, as the phone's first step does, and reports what the server answered.
    private const string EXCHANGE = """
        const server = process.env.SCRIBEWORKS_JOURNEY_SERVER;
        const response = await fetch(`${server}/api/auth/device-sessions/exchange`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ code: process.env.SCRIBEWORKS_JOURNEY_CODE, verifier: process.env.SCRIBEWORKS_JOURNEY_VERIFIER }),
        });
        const ok = response.ok;
        console.log(JSON.stringify({ protocol: 1, app: '0', steps: [{ name: 'sign in', ok, detail: ok ? null : String(response.status),
          calls: [{ method: 'POST', path: '/api/auth/device-sessions/exchange', status: response.status }] }] }));
        process.exit(ok ? 0 : 1);
        """;

    [Test]
    public async Task Journeys_AgainstThisServer_ShouldSignIn()
    {
        var folder = Path.Combine(Path.GetTempPath(), "appcompat-real-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        var script = Path.Combine(folder, "exchange.mjs");
        await File.WriteAllTextAsync(script, EXCHANGE);
        var settings = new JourneySettings(TimeSpan.FromSeconds(60), folder, "node", false, null, null);
        int processId;
        string dataFolder;
        try
        {
            await using (var server = await new JourneyServers(TimeProvider.System, settings).StartThisCheckoutAsync(CancellationToken.None))
            {
                var checkout = (CheckoutServer)server;
                processId = checkout.ProcessId;
                dataFolder = checkout.DataFolder;

                var login = await server.NewLoginAsync(CancellationToken.None);
                var outcome = await new NodeJourneyRunner(settings, TimeProvider.System).RunAsync(script, login, older: false, CancellationToken.None);

                outcome.Problem.ShouldBeNull();
                outcome.Report!.Failed.ShouldBeEmpty();
                outcome.Report.Steps.Single().Calls.Single().Status.ShouldBe(201);
            }

            Directory.Exists(dataFolder).ShouldBeFalse();
            Should.Throw<ArgumentException>(() => Process.GetProcessById(processId));
        }
        finally
        {
            Directory.Delete(folder, recursive: true);
        }
    }

    [Test]
    public async Task OldServers_AgainstLatest_ShouldSignIn()
    {
        if (!await DockerAvailableAsync())
        {
            Assert.Ignore("Docker is not available, so the latest image can't be started.");
        }

        var folder = Path.Combine(Path.GetTempPath(), "appcompat-real-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        var script = Path.Combine(folder, "exchange.mjs");
        await File.WriteAllTextAsync(script, EXCHANGE);
        var settings = new JourneySettings(TimeSpan.FromSeconds(60), folder, "node", false, null, null);
        var container = "";
        try
        {
            await using var server = await new JourneyServers(TimeProvider.System, settings).StartImageAsync("ghcr.io/scribeworksapp/scribeworks:latest", CancellationToken.None);
            container = ((DockerServer)server).ContainerName;

            var login = await server.NewLoginAsync(CancellationToken.None);
            var outcome = await new NodeJourneyRunner(settings, TimeProvider.System).RunAsync(script, login, older: true, CancellationToken.None);

            outcome.Problem.ShouldBeNull();
            outcome.Report!.Failed.ShouldBeEmpty();
        }
        finally
        {
            Directory.Delete(folder, recursive: true);
        }

        var left = await DockerCommand.RunAsync(CancellationToken.None, "ps", "--all", "--filter", $"name=^{container}$", "--quiet");
        left.Output.Trim().ShouldBeEmpty();
    }

    private static async Task<bool> DockerAvailableAsync()
    {
        try
        {
            return (await DockerCommand.RunAsync(CancellationToken.None, "info", "--format", "{{.ServerVersion}}")).ExitCode == 0;
        }
        catch (JourneyServerException)
        {
            return false;
        }
    }
}
