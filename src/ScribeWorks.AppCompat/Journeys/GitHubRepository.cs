using System.Text.RegularExpressions;

namespace ScribeWorks.AppCompat.Journeys;

// The owner and name in `git remote get-url origin`, as GitHub spells them. Docker image names are lower case.
public sealed partial record GitHubRepository(string Owner, string Name)
{
    public string ImageName => $"ghcr.io/{Owner}/{Name}".ToLowerInvariant();

    public Uri AssetUrl(string tag, string asset) => new($"https://github.com/{Owner}/{Name}/releases/download/{tag}/{asset}");

    public static GitHubRepository Parse(string remote)
    {
        var match = RemotePattern().Match(remote.Trim());
        return match.Success
            ? new GitHubRepository(match.Groups["owner"].Value, match.Groups["name"].Value)
            : throw new InvalidOperationException($"'{remote.Trim()}' is not a GitHub address, so the releases can't be found.");
    }

    // https://github.com/owner/repo.git, git@github.com:owner/repo.git, ssh://git@github.com/owner/repo
    [GeneratedRegex(@"github\.com[:/](?<owner>[^/\s]+)/(?<name>[^/\s]+?)(\.git)?/?$")]
    private static partial Regex RemotePattern();
}
