using System.Text.RegularExpressions;

namespace ScribeWorks.WebApi.Tests.Architecture;

// Rules about where code may read what, checked on the source files of the web API.
public partial class ArchitectureTests
{
    // Only the AI feature and the LLM client's own folder read the endpoint SCR-3's settings resolve (D17): everyone else asks ILlmRouter.
    [Test]
    public void OnlyAiReadsTheEndpoint_WhenSourceIsScanned_ShouldFindNoOtherReader()
    {
        var root = WebApiSourceRoot();
        var allowed = new[] { Path.Combine(root, "Features", "Ai") + Path.DirectorySeparatorChar, Path.Combine(root, "Features", "Summaries", "Llm") + Path.DirectorySeparatorChar };
        var files = Directory.EnumerateFiles(root, "*.cs", SearchOption.AllDirectories)
            .Where(f => !f.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}") && !f.Contains($"{Path.DirectorySeparatorChar}Migrations{Path.DirectorySeparatorChar}"))
            .ToList();

        var readers = files.Where(f => !allowed.Any(a => f.StartsWith(a, StringComparison.Ordinal)) && SetupEndpoint().IsMatch(File.ReadAllText(f))).ToList();

        files.Any(f => f.EndsWith("LlmRouter.cs", StringComparison.Ordinal) && SetupEndpoint().IsMatch(File.ReadAllText(f))).ShouldBeTrue("the check finds no read of the endpoint at all, so it proves nothing");
        readers.Select(f => Path.GetRelativePath(root, f)).ShouldBeEmpty();
    }

    // setup.Endpoint, (await settings.GetAsync(...)).Endpoint, and settings.GetAsync(...).Result.Endpoint.
    [GeneratedRegex(@"\b[sS]etup\??\.Endpoint\b|GetAsync\([^)]*\)\)\.Endpoint\b")]
    private static partial Regex SetupEndpoint();

    private static string WebApiSourceRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir != null && !Directory.Exists(Path.Combine(dir.FullName, "ScribeWorks.WebApi", "Features")))
        {
            dir = dir.Parent;
        }
        return dir == null ? throw new DirectoryNotFoundException("ScribeWorks.WebApi source folder not found above the test output.") : Path.Combine(dir.FullName, "ScribeWorks.WebApi");
    }
}
