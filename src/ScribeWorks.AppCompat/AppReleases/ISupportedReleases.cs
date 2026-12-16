namespace ScribeWorks.AppCompat.AppReleases;

public interface ISupportedReleases
{
    // Newest first.
    Task<IReadOnlyList<AppRelease>> ListAsync(CancellationToken ct);

    // Whether the first app-v tag is older than the support window, so the builds before it are out of support; null when there are no tags.
    Task<bool?> IsFirstReleaseOutOfSupportAsync(CancellationToken ct);
}
