using ScribeWorks.AppCompat.Journeys;

namespace ScribeWorks.AppCompat.Tests.Journeys;

public sealed class FakeOrigin : IRepositoryOrigin
{
    public Task<GitHubRepository> ReadAsync(string repositoryRoot, CancellationToken ct) => Task.FromResult(new GitHubRepository("Owner", "Repo"));
}
