using System.Text.Json;

namespace ScribeWorks.AppCompat.AppReleases;

// src/contracts/app-support.json: a release is supported while its commit is at most Days old, or when its version is in Also.
public sealed record AppSupport(int Days, IReadOnlyList<string> Also)
{
    public const string PATH = "src/contracts/app-support.json";

    private static readonly JsonSerializerOptions JSON = new(JsonSerializerDefaults.Web);

    public static async Task<AppSupport> ReadAsync(string repositoryRoot, CancellationToken ct)
    {
        await using var stream = File.OpenRead(Path.Combine(repositoryRoot, PATH));
        return await JsonSerializer.DeserializeAsync<AppSupport>(stream, JSON, ct)
            ?? throw new InvalidDataException($"{PATH} is empty.");
    }
}
