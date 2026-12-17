using ScribeWorks.AppCompat.AppReleases;

namespace ScribeWorks.AppCompat.Tests.Api;

public sealed class StubReleases(IReadOnlyList<AppRelease> releases) : ISupportedReleases
{
    public Task<IReadOnlyList<AppRelease>> ListAsync(CancellationToken ct) => Task.FromResult(releases);

    public Task<bool?> IsFirstReleaseOutOfSupportAsync(CancellationToken ct) => Task.FromResult<bool?>(releases.Count == 0 ? null : false);
}
