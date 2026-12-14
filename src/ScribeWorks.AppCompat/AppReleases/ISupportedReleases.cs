namespace ScribeWorks.AppCompat.AppReleases;

public interface ISupportedReleases
{
    // Newest first.
    Task<IReadOnlyList<AppRelease>> ListAsync(CancellationToken ct);
}
