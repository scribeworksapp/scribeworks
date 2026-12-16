using System.Globalization;
using System.Text.RegularExpressions;

namespace ScribeWorks.AppCompat.AppReleases;

// A release is the git tag app-v<major.minor.patch> (K4). Its age is its commit's date: the tag is made when the build is.
public sealed partial class GitSupportedReleases(string repositoryRoot, TimeProvider clock) : ISupportedReleases
{
    // refname, tagged object, commit an annotated tag points at, committer date, committer date of that commit
    private const string FORMAT = "%(refname:short)|%(objectname)|%(*objectname)|%(committerdate:iso-strict)|%(*committerdate:iso-strict)";

    public async Task<IReadOnlyList<AppRelease>> ListAsync(CancellationToken ct)
    {
        var support = await AppSupport.ReadAsync(repositoryRoot, ct);
        var limit = clock.GetUtcNow() - TimeSpan.FromDays(support.Days);
        return (await ReadTagsAsync(ct))
            .Where(r => r.ReleasedAt >= limit || support.Also.Contains(r.Version))
            .OrderByDescending(r => r.ReleasedAt)
            .ThenByDescending(r => r.Version, StringComparer.Ordinal)
            .ToList();
    }

    public async Task<bool?> IsFirstReleaseOutOfSupportAsync(CancellationToken ct)
    {
        var tags = await ReadTagsAsync(ct);
        if (tags.Count == 0)
        {
            return null;
        }

        var support = await AppSupport.ReadAsync(repositoryRoot, ct);
        return tags.Min(r => r.ReleasedAt) < clock.GetUtcNow() - TimeSpan.FromDays(support.Days);
    }

    private async Task<List<AppRelease>> ReadTagsAsync(CancellationToken ct)
    {
        var lines = await Git.RunAsync(repositoryRoot, ct, "for-each-ref", $"--format={FORMAT}", "refs/tags/app-v*");
        return lines
            .Split('\n', StringSplitOptions.RemoveEmptyEntries)
            .Select(ParseTag)
            .OfType<AppRelease>()
            .ToList();
    }

    private static AppRelease? ParseTag(string line)
    {
        var parts = line.Split('|');
        var match = TagPattern().Match(parts[0]);
        if (!match.Success)
        {
            return null;
        }

        var annotated = parts[2].Length > 0;
        var date = annotated ? parts[4] : parts[3];
        return new AppRelease(match.Groups[1].Value, parts[0], annotated ? parts[2] : parts[1], DateTimeOffset.Parse(date, CultureInfo.InvariantCulture));
    }

    [GeneratedRegex(@"^app-v(\d+\.\d+\.\d+)$")]
    private static partial Regex TagPattern();
}
