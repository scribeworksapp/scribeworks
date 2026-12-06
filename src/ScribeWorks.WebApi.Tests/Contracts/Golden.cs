using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Tests.Contracts;

/// <summary>Reads golden JSON from <c>src/contracts/</c>.</summary>
public static class Golden
{
    private static readonly string ContractsDir = FindContractsDir();

    /// <summary>Loads a golden file by its path under <c>src/contracts/</c>, e.g. "recordings/storage.json".</summary>
    public static JsonNode Load(string path) =>
        JsonNode.Parse(File.ReadAllText(Path.Combine(ContractsDir, path)))!;

    /// <summary>Loads a golden text file (such as summaries/summary.md) as it is on disk.</summary>
    public static string LoadText(string path) => File.ReadAllText(Path.Combine(ContractsDir, path));

    private static string FindContractsDir()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var candidate = Path.Combine(dir.FullName, "contracts");
            if (File.Exists(Path.Combine(candidate, "README.md")))
            {
                return candidate;
            }
        }

        throw new DirectoryNotFoundException("No folder with contracts/README.md above " + AppContext.BaseDirectory);
    }
}
