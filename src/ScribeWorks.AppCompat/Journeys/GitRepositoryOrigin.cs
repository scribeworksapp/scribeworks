using ScribeWorks.AppCompat.AppReleases;

namespace ScribeWorks.AppCompat.Journeys;

public sealed class GitRepositoryOrigin : IRepositoryOrigin
{
    public async Task<GitHubRepository> ReadAsync(string repositoryRoot, CancellationToken ct)
        => GitHubRepository.Parse(await Git.RunAsync(repositoryRoot, ct, "remote", "get-url", "origin"));
}
