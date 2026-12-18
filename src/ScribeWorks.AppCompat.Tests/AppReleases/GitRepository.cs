using System.Diagnostics;

namespace ScribeWorks.AppCompat.Tests.AppReleases;

// A throwaway git repository in its own folder, with commits and tags at dates the test picks.
public sealed class GitRepository : IDisposable
{
    public GitRepository()
    {
        Root = Path.Combine(Path.GetTempPath(), "appcompat-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Root);
        Run("init", "--quiet");
    }

    public string Root { get; }

    public void CommitAndTag(string tag, DateTimeOffset when)
    {
        File.WriteAllText(Path.Combine(Root, "file.txt"), tag);
        Run("add", ".");
        Run(when, "commit", "--quiet", "-m", tag);
        Run("tag", tag);
    }

    public void Dispose() => Directory.Delete(Root, recursive: true);

    private void Run(params string[] arguments) => Run(DateTimeOffset.UnixEpoch, arguments);

    private void Run(DateTimeOffset when, params string[] arguments)
    {
        var start = new ProcessStartInfo("git") { WorkingDirectory = Root, RedirectStandardError = true };
        foreach (var argument in new[] { "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false" }.Concat(arguments))
        {
            start.ArgumentList.Add(argument);
        }

        start.Environment["GIT_COMMITTER_DATE"] = when.ToString("o");
        start.Environment["GIT_AUTHOR_DATE"] = when.ToString("o");
        using var process = Process.Start(start)!;
        var error = process.StandardError.ReadToEnd();
        process.WaitForExit();
        process.ExitCode.ShouldBe(0, error);
    }
}
