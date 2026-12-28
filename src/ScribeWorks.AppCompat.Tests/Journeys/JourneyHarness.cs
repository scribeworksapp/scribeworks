using ScribeWorks.AppCompat.Checks;
using ScribeWorks.AppCompat.Journeys;

namespace ScribeWorks.AppCompat.Tests.Journeys;

// One check wired to stubs for the releases, the download and the servers, with real Node running small scripts.
public sealed class JourneyHarness : IDisposable
{
    private readonly StringWriter _output = new();

    public JourneyHarness(FakeJourneyServers servers, string[] versions, TimeSpan? timeout = null, bool githubActions = false, bool realServers = false, TimeProvider? clock = null)
    {
        Root = Path.Combine(Path.GetTempPath(), "appcompat-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Root);
        Servers = servers;
        Handler = new StubHandler();
        Settings = new JourneySettings(timeout ?? TimeSpan.FromSeconds(30), Path.Combine(Root, "cache"), "node", githubActions, "journey@example.test", "not-used");
        Check = new JourneysCheck(
            new FakeReleases(versions.Select(FakeReleases.Release).ToArray()),
            new FakeOrigin(),
            new JourneyFiles(new StubHttpClientFactory(Handler), Settings),
            realServers ? new JourneyServers(TimeProvider.System, Settings) : servers,
            new NodeJourneyRunner(Settings, TimeProvider.System),
            new JourneyOutput(_output, Settings),
            clock ?? TimeProvider.System);
    }

    public string Root { get; }

    public FakeJourneyServers Servers { get; }

    public StubHandler Handler { get; }

    public JourneySettings Settings { get; }

    public JourneysCheck Check { get; }

    public string Output => _output.ToString();

    // How many times a journey file ran: each one appends a line next to itself.
    public int Runs => Directory.Exists(Settings.CacheFolder)
        ? Directory.GetFiles(Settings.CacheFolder, "*.ran", SearchOption.AllDirectories).Sum(f => File.ReadAllLines(f).Length)
        : 0;

    public void BuildCheckoutFile(string script)
    {
        var folder = Path.Combine(Root, "src", "ScribeWorks.Mobile", "dist-journey");
        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, JourneyFiles.ASSET), script);
    }

    public string CheckoutFile => Path.Combine(Root, "src", "ScribeWorks.Mobile", "dist-journey", JourneyFiles.ASSET);

    public Task<CheckResult> RunAsync(bool oldServers = false, Uri? server = null) => Check.RunAsync(new CheckOptions(Root, Server: server, OldServers: oldServers), CancellationToken.None);

    public void Dispose() => Directory.Delete(Root, recursive: true);
}
