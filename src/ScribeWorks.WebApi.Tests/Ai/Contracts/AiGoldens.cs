namespace ScribeWorks.WebApi.Tests.Ai.Contracts;

/// <summary>The files of src/contracts/ai/.</summary>
public static class AiGoldens
{
    public static string Dir { get; } = Path.GetDirectoryName(ResolveReadme())! + "/ai";

    public static IEnumerable<string> JsonNames() =>
        Directory.GetFiles(Dir, "*.json").Select(f => Path.GetFileName(f));

    private static string ResolveReadme()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var candidate = Path.Combine(dir.FullName, "contracts", "README.md");
            if (File.Exists(candidate))
            {
                return candidate;
            }
        }

        throw new DirectoryNotFoundException("No contracts/README.md above " + AppContext.BaseDirectory);
    }
}
