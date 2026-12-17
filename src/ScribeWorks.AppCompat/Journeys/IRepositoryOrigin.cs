namespace ScribeWorks.AppCompat.Journeys;

public interface IRepositoryOrigin
{
    Task<GitHubRepository> ReadAsync(string repositoryRoot, CancellationToken ct);
}
