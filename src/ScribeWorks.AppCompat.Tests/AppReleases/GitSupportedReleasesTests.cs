using System.Text.Json;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.AppCompat.AppReleases;

namespace ScribeWorks.AppCompat.Tests.AppReleases;

public class GitSupportedReleasesTests
{
    private static readonly DateTimeOffset NOW = new(2026, 12, 14, 12, 0, 0, TimeSpan.Zero);

    [Test]
    public async Task Releases_WhenTagIsOlderThanDays_ShouldLeaveItOutUnlessInAlso()
    {
        using var repository = new GitRepository();
        repository.CommitAndTag("app-v0.0.10", NOW.AddDays(-100));
        repository.CommitAndTag("app-v0.0.20", NOW.AddDays(-90));
        repository.CommitAndTag("app-v0.0.40", NOW.AddDays(-59));
        repository.CommitAndTag("app-v0.0.50", NOW.AddDays(-1));
        repository.CommitAndTag("not-a-release", NOW);
        WriteSupport(repository, days: 60, also: ["0.0.10"]);

        var releases = await new GitSupportedReleases(repository.Root, new FakeTimeProvider(NOW)).ListAsync(CancellationToken.None);

        releases.Select(r => r.Version).ShouldBe(["0.0.50", "0.0.40", "0.0.10"]);
        releases[0].Tag.ShouldBe("app-v0.0.50");
        releases[0].ReleasedAt.ShouldBe(NOW.AddDays(-1));
        releases[0].Commit.Length.ShouldBe(40);
    }

    [Test]
    public async Task Releases_WhenNothingIsSupported_ShouldBeEmpty()
    {
        using var repository = new GitRepository();
        repository.CommitAndTag("app-v0.0.1", NOW.AddDays(-400));
        WriteSupport(repository, days: 60, also: []);

        var releases = await new GitSupportedReleases(repository.Root, new FakeTimeProvider(NOW)).ListAsync(CancellationToken.None);

        releases.ShouldBeEmpty();
    }

    private static void WriteSupport(GitRepository repository, int days, string[] also)
    {
        var path = Path.Combine(repository.Root, AppSupport.PATH);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, JsonSerializer.Serialize(new { days, also }));
    }
}
