namespace ScribeWorks.AppCompat.Journeys;

// A server run from a Docker image on a free port. The container has a name of its own and is removed when the server is.
public sealed class DockerServer : JourneyServer
{
    private const int PULL_ATTEMPTS = 3;
    private const int CONTAINER_PORT = 8080;
    private static readonly TimeSpan PULL_PAUSE = TimeSpan.FromSeconds(3);

    private readonly string _container;

    private DockerServer(string image, Uri address, TestAccount account, string container)
        : base($"image {image}", address, account.Email, account.Password)
    {
        _container = container;
    }

    public static async Task<DockerServer> StartAsync(string image, TimeProvider clock, CancellationToken ct)
    {
        await PullAsync(image, clock, ct);
        var container = "appcompat-" + Guid.NewGuid().ToString("N");
        var address = new Uri($"http://127.0.0.1:{FreePort.Find()}");
        var account = TestAccount.Random();
        var arguments = new List<string>
        {
            "run", "--detach", "--name", container, "--publish", $"127.0.0.1:{address.Port}:{CONTAINER_PORT}",
            "--env", $"SCRIBEWORKS_PUBLIC_URL={address.ToString().TrimEnd('/')}",
            "--env", "SCRIBEWORKS_BLOB_PATH=/data/blobs",
        };
        foreach (var (key, value) in account.Environment)
        {
            arguments.Add("--env");
            arguments.Add($"{key}={value}");
        }

        arguments.Add(image);
        try
        {
            var run = await DockerCommand.RunAsync(ct, [.. arguments]);
            if (run.ExitCode != 0)
            {
                throw new JourneyServerException($"docker run {image} failed: {run.Error}");
            }

            var problem = await HealthWait.UntilHealthyAsync(address, TimeSpan.FromSeconds(120), clock, () => null, ct);
            if (problem != null)
            {
                var logs = await DockerCommand.RunAsync(CancellationToken.None, "logs", "--tail", "15", container);
                throw new JourneyServerException($"{problem} Its last output: {logs.Output.Trim()} {logs.Error}".Replace('\n', '|'));
            }

            return new DockerServer(image, address, account, container);
        }
        catch
        {
            await RemoveAsync(container);
            throw;
        }
    }

    // The name `docker ps` shows, so a test can look for this server alone.
    public string ContainerName => _container;

    protected override async ValueTask StopAsync() => await RemoveAsync(_container);

    private static async Task PullAsync(string image, TimeProvider clock, CancellationToken ct)
    {
        DockerResult? last = null;
        for (var attempt = 1; attempt <= PULL_ATTEMPTS; attempt++)
        {
            last = await DockerCommand.RunAsync(ct, "pull", "--quiet", image);
            if (last.ExitCode == 0)
            {
                return;
            }

            // A tag the registry doesn't have is final. Anything else (network, rate limit) may pass on the next try.
            if (last.Error.Contains("manifest unknown", StringComparison.OrdinalIgnoreCase) || last.Error.Contains("not found", StringComparison.OrdinalIgnoreCase))
            {
                throw new ImageNotFoundException(image);
            }

            if (attempt < PULL_ATTEMPTS)
            {
                await Task.Delay(PULL_PAUSE, clock, ct);
            }
        }

        throw new JourneyServerException($"docker pull {image} failed {PULL_ATTEMPTS} times: {last!.Error}");
    }

    // Stops and removes it, also when the run was cancelled, so nothing uses the caller's token.
    private static async Task RemoveAsync(string container)
        => await DockerCommand.RunAsync(CancellationToken.None, "rm", "--force", "--volumes", container);
}
