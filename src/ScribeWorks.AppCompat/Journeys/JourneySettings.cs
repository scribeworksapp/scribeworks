namespace ScribeWorks.AppCompat.Journeys;

// Everything the check reads from its surroundings, so a test can set it.
public sealed record JourneySettings(
    TimeSpan Timeout,
    string CacheFolder,
    string Node,
    bool GitHubActions,
    string? AccountEmail,
    string? AccountPassword)
{
    public static JourneySettings FromEnvironment()
    {
        var cache = Environment.GetEnvironmentVariable("XDG_CACHE_HOME") is { Length: > 0 } xdg
            ? xdg
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".cache");
        return new JourneySettings(
            TimeSpan.FromMinutes(2),
            Path.Combine(cache, "scribeworks-appcompat", "journeys"),
            "node",
            Environment.GetEnvironmentVariable("GITHUB_ACTIONS") == "true",
            Environment.GetEnvironmentVariable("SCRIBEWORKS_TEST_USER_EMAIL"),
            Environment.GetEnvironmentVariable("SCRIBEWORKS_TEST_USER_PASSWORD"));
    }
}
