using System.Diagnostics;
using ScribeWorks.AppCompat.Api;
using ScribeWorks.AppCompat.AppReleases;
using ScribeWorks.AppCompat.Spec;

namespace ScribeWorks.AppCompat.Tests.Api;

// A throwaway repository holding phone documents: the working tree's, the baseline and one commit per release.
public sealed class ApiRepository : IDisposable
{
    public ApiRepository(bool withTool = true)
    {
        Root = Path.Combine(Path.GetTempPath(), "appcompat-api-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Path.Combine(Root, "src", "contracts", "app-baseline"));
        if (withTool)
        {
            File.Copy(FindToolManifest(), Path.Combine(Root, "dotnet-tools.json"));
        }

        Run("init", "--quiet");
    }

    public string Root { get; }

    private readonly List<AppRelease> _releases = [];
    private string? _newDocument;

    public IReadOnlyList<AppRelease> Releases => _releases;

    // The working tree's document. Releases are committed over the same path, so it is put back after each one.
    public void WriteNew(string document)
    {
        _newDocument = document;
        File.WriteAllText(Path.Combine(Root, SpecCheck.PATH), document);
    }

    public void WriteSupport(int days) => File.WriteAllText(Path.Combine(Root, AppSupport.PATH), $$"""{ "days": {{days}}, "also": [] }""");

    public void WriteBaseline(string document) => File.WriteAllText(Path.Combine(Root, ApiCheck.BASELINE_PATH), document);

    // The checkout's own list, not a release's.
    public void WriteOwnOpenValues(string text) => File.WriteAllText(Path.Combine(Root, OpenValues.PATH), text);

    public void WriteAccepted(string text) => File.WriteAllText(Path.Combine(Root, ApiCheck.ACCEPTED_PATH), text);

    // Commits the release's own document (and open-values list, when there is one) and records it as a supported release.
    public void Release(string version, string? document, string? openValues = null, DateTimeOffset? when = null)
    {
        WriteFile(SpecCheck.PATH, document);
        WriteFile(OpenValues.PATH, openValues);
        File.WriteAllText(Path.Combine(Root, "release.txt"), version);
        Run("add", "-A");
        Run(when ?? DateTimeOffset.UnixEpoch, "commit", "--quiet", "--allow-empty", "-m", version);
        var commit = Run("rev-parse", "HEAD").Trim();
        if (when != null)
        {
            Run("tag", "app-v" + version);
        }

        _releases.Add(new AppRelease(version, "app-v" + version, commit, when ?? DateTimeOffset.UnixEpoch));
        WriteFile(OpenValues.PATH, null);
        WriteFile(SpecCheck.PATH, _newDocument);
    }

    public void Dispose() => Directory.Delete(Root, recursive: true);

    private void WriteFile(string path, string? text)
    {
        var full = Path.Combine(Root, path);
        if (text == null)
        {
            File.Delete(full);
            return;
        }

        File.WriteAllText(full, text);
    }

    private static string FindToolManifest()
    {
        for (var folder = new DirectoryInfo(AppContext.BaseDirectory); folder != null; folder = folder.Parent)
        {
            var candidate = Path.Combine(folder.FullName, "dotnet-tools.json");
            if (File.Exists(candidate))
            {
                return candidate;
            }
        }

        throw new FileNotFoundException("dotnet-tools.json was not found above the test folder.");
    }

    private string Run(params string[] arguments) => Run(DateTimeOffset.UnixEpoch, arguments);

    private string Run(DateTimeOffset when, params string[] arguments)
    {
        var start = new ProcessStartInfo("git") { WorkingDirectory = Root, RedirectStandardOutput = true, RedirectStandardError = true };
        foreach (var argument in new[] { "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false" }.Concat(arguments))
        {
            start.ArgumentList.Add(argument);
        }

        start.Environment["GIT_COMMITTER_DATE"] = when.ToString("o");
        start.Environment["GIT_AUTHOR_DATE"] = when.ToString("o");
        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEnd();
        var error = process.StandardError.ReadToEnd();
        process.WaitForExit();
        process.ExitCode.ShouldBe(0, error);
        return output;
    }
}
