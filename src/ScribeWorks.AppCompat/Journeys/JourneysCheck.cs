using ScribeWorks.AppCompat.AppReleases;
using ScribeWorks.AppCompat.Checks;
using ScribeWorks.WebApi.Features.DeviceSessions;

namespace ScribeWorks.AppCompat.Journeys;

// `journeys`: every supported release's own client against this checkout's server (K3, K5, K8), then this checkout's client.
// `journeys --old-servers`: this checkout's client against older server images.
public sealed class JourneysCheck(
    ISupportedReleases releases,
    IRepositoryOrigin origin,
    JourneyFiles files,
    IJourneyServers servers,
    IJourneyRunner runner,
    JourneyOutput output,
    TimeProvider clock) : ICheck
{
    private const string CHECKOUT = "this checkout";

    // One more second than ExchangeLimiter's window, so a sign-in never lands on its edge.
    private static readonly TimeSpan SIGN_IN_WINDOW = TimeSpan.FromSeconds(61);

    public string Verb => "journeys";

    public async Task<CheckResult> RunAsync(CheckOptions options, CancellationToken ct)
    {
        var repository = await origin.ReadAsync(options.RepositoryRoot, ct);
        var supported = await releases.ListAsync(ct);
        var checkoutFile = Path.Combine(options.RepositoryRoot, "src", "ScribeWorks.Mobile", "dist-journey", JourneyFiles.ASSET);
        return options.OldServers
            ? await RunOldServersAsync(repository, supported, checkoutFile, ct)
            : await RunReleasesAsync(options, repository, supported, checkoutFile, ct);
    }

    private async Task<CheckResult> RunReleasesAsync(CheckOptions options, GitHubRepository repository, IReadOnlyList<AppRelease> supported, string checkoutFile, CancellationToken ct)
    {
        try
        {
            var found = new List<(string Build, string Path)>();
            var without = new List<string>();
            foreach (var release in supported)
            {
                var path = await files.GetAsync(repository, release, ct);
                if (path == null)
                {
                    without.Add(release.Version);
                }
                else
                {
                    found.Add((release.Version, path));
                }
            }

            if (without.Count > 0)
            {
                await output.NoteAsync($"journeys: no journey file for {string.Join(", ", without)} (the release published none), so those builds are not covered.");
            }

            if (File.Exists(checkoutFile))
            {
                found.Add((CHECKOUT, checkoutFile));
            }
            else
            {
                await output.NotBuiltAsync(checkoutFile);
            }

            var distinct = await DistinctAsync(found, ct);
            if (distinct.Count == 0)
            {
                await output.NoFileToRunAsync();
                return CheckResult.CouldNotRun;
            }

            // Every file signs in once, and a server allows PER_MINUTE sign-ins a minute from one address. Each batch gets a
            // fresh server, whose count starts at zero. A server we were given can't be replaced, so there we wait instead.
            var worst = CheckResult.Passed;
            var first = true;
            foreach (var batch in distinct.Chunk(ExchangeLimiter.PER_MINUTE))
            {
                if (!first && options.Server != null)
                {
                    await output.NoteAsync($"journeys: waiting {SIGN_IN_WINDOW.TotalSeconds:0} seconds, because the server allows {ExchangeLimiter.PER_MINUTE} sign-ins a minute.");
                    await Task.Delay(SIGN_IN_WINDOW, clock, ct);
                }

                first = false;
                worst = Worse(worst, await RunBatchAsync(batch, options.Server, ct));
            }

            return worst;
        }
        catch (JourneyServerException e)
        {
            await output.ErrorAsync($"journeys: {e.Message}");
            return CheckResult.CouldNotRun;
        }
    }

    private async Task<CheckResult> RunBatchAsync(JourneyFile[] batch, Uri? address, CancellationToken ct)
    {
        await using var server = address != null ? await servers.UseAddressAsync(address, ct) : await servers.StartThisCheckoutAsync(ct);
        await output.NoteAsync($"journeys: {batch.Length} distinct file(s) against {server.Name} ({server.Address})");
        var worst = CheckResult.Passed;
        foreach (var file in batch)
        {
            worst = Worse(worst, await RunFileAsync(file, server, older: false, ct));
        }

        return worst;
    }

    private async Task<CheckResult> RunOldServersAsync(GitHubRepository repository, IReadOnlyList<AppRelease> supported, string checkoutFile, CancellationToken ct)
    {
        if (!File.Exists(checkoutFile))
        {
            await output.NoFileToRunAsync();
            return CheckResult.CouldNotRun;
        }

        var file = new JourneyFile(checkoutFile, await JourneyFiles.HashAsync(checkoutFile, ct), [CHECKOUT]);
        await output.NoteAsync($"journeys --old-servers: {CHECKOUT}'s journey file ({checkoutFile}) against older servers; a step may pass through its olderServer check");
        var worst = await RunOnImageAsync($"{repository.ImageName}:latest", file, ct);

        // The oldest supported release's image. Publishing can skip a commit, so a missing one falls to the next newer release.
        // With no releases yet, latest alone is the older server.
        var oldestFirst = supported.Reverse().ToList();
        for (var i = 0; i < oldestFirst.Count; i++)
        {
            var image = $"{repository.ImageName}:{oldestFirst[i].Commit}";
            try
            {
                await using var server = await servers.StartImageAsync(image, ct);
                if (i > 0)
                {
                    await output.NoteAsync($"journeys --old-servers: the image of {oldestFirst[0].Tag} does not exist, so {oldestFirst[i].Tag} is the oldest server used.");
                }

                return Worse(worst, await RunFileAsync(file, server, older: true, ct));
            }
            catch (ImageNotFoundException)
            {
                // try the next newer release
            }
            catch (JourneyServerException e)
            {
                await output.ErrorAsync($"journeys --old-servers: {e.Message}");
                return Worse(worst, CheckResult.CouldNotRun);
            }
        }

        if (oldestFirst.Count > 0)
        {
            await output.ErrorAsync("journeys --old-servers: none of the supported releases has a published image, so the oldest supported server was not checked.");
            return Worse(worst, CheckResult.CouldNotRun);
        }

        await output.NoteAsync("journeys --old-servers: there are no supported releases yet, so latest is the only older server.");
        return worst;
    }

    private async Task<CheckResult> RunOnImageAsync(string image, JourneyFile file, CancellationToken ct)
    {
        try
        {
            await using var server = await servers.StartImageAsync(image, ct);
            return await RunFileAsync(file, server, older: true, ct);
        }
        catch (JourneyServerException e)
        {
            await output.ErrorAsync($"journeys --old-servers: {e.Message}");
            return CheckResult.CouldNotRun;
        }
    }

    private async Task<CheckResult> RunFileAsync(JourneyFile file, IJourneyServer server, bool older, CancellationToken ct)
    {
        var login = await server.NewLoginAsync(ct);
        var outcome = await runner.RunAsync(file.Path, login, older, ct);
        return await output.ReportAsync(file, server.Name, outcome);
    }

    // The same bytes are one file, however many builds share them.
    private static async Task<List<JourneyFile>> DistinctAsync(List<(string Build, string Path)> found, CancellationToken ct)
    {
        var byHash = new Dictionary<string, (string Path, List<string> Builds)>();
        foreach (var (build, path) in found)
        {
            var hash = await JourneyFiles.HashAsync(path, ct);
            if (!byHash.TryGetValue(hash, out var entry))
            {
                entry = (path, []);
                byHash[hash] = entry;
            }

            entry.Builds.Add(build);
        }

        return byHash.Select(e => new JourneyFile(e.Value.Path, e.Key, e.Value.Builds)).ToList();
    }

    private static CheckResult Worse(CheckResult a, CheckResult b) => (CheckResult)Math.Max((int)a, (int)b);
}
