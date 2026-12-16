using ScribeWorks.AppCompat.AppReleases;

namespace ScribeWorks.AppCompat.Tests.Journeys;

public sealed class FakeReleases(params AppRelease[] releases) : ISupportedReleases
{
    public Task<IReadOnlyList<AppRelease>> ListAsync(CancellationToken ct) => Task.FromResult<IReadOnlyList<AppRelease>>(releases);

    // Newest first, like the real list: versions as given, newest first.
    public static AppRelease Release(string version) => new(version, "app-v" + version, "commit" + version.Replace(".", ""), DateTimeOffset.UnixEpoch);
}
