namespace ScribeWorks.AppCompat.AppReleases;

public sealed record AppRelease(string Version, string Tag, string Commit, DateTimeOffset ReleasedAt);
