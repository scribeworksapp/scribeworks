using System.Security.Cryptography;
using ScribeWorks.AppCompat.AppReleases;

namespace ScribeWorks.AppCompat.Journeys;

// The journey file each release published (K8), kept in the user's cache folder by version: a released file never changes.
public sealed class JourneyFiles(IHttpClientFactory http, JourneySettings settings)
{
    public const string ASSET = "app-journey.mjs";

    // The path of the file, or null when the release has no such asset.
    public async Task<string?> GetAsync(GitHubRepository repository, AppRelease release, CancellationToken ct)
    {
        var folder = Path.Combine(settings.CacheFolder, release.Version);
        var path = Path.Combine(folder, ASSET);
        if (File.Exists(path))
        {
            return path;
        }

        using var client = http.CreateClient();
        using var response = await GetResponseAsync(client, repository.AssetUrl(release.Tag, ASSET), ct);
        if (response.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            return null;
        }

        if (!response.IsSuccessStatusCode)
        {
            throw new JourneyServerException($"Downloading {ASSET} of {release.Tag} answered {(int)response.StatusCode}.");
        }

        Directory.CreateDirectory(folder);
        var partial = path + "." + Guid.NewGuid().ToString("N") + ".part";
        await File.WriteAllBytesAsync(partial, await response.Content.ReadAsByteArrayAsync(ct), ct);
        File.Move(partial, path, overwrite: true);
        return path;
    }

    private static async Task<HttpResponseMessage> GetResponseAsync(HttpClient client, Uri url, CancellationToken ct)
    {
        try
        {
            return await client.GetAsync(url, ct);
        }
        catch (HttpRequestException e)
        {
            throw new JourneyServerException($"Downloading {url} failed: {e.Message}");
        }
    }

    public static async Task<string> HashAsync(string path, CancellationToken ct)
        => Convert.ToHexStringLower(SHA256.HashData(await File.ReadAllBytesAsync(path, ct)));
}
