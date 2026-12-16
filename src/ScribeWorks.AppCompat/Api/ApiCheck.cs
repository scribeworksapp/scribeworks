using System.Text.Json.Nodes;
using ScribeWorks.AppCompat.AppReleases;
using ScribeWorks.AppCompat.Checks;
using ScribeWorks.AppCompat.Spec;

namespace ScribeWorks.AppCompat.Api;

// Compares the phone's document in the working tree with the baseline and with every supported release (K3, K9, K10).
public sealed class ApiCheck(ISupportedReleases releases, TextWriter output) : ICheck
{
    public const string BASELINE_PATH = "src/contracts/app-baseline/openapi-phone.json";

    public const string ACCEPTED_PATH = "src/contracts/app-accepted-breaks.txt";

    private const string BASELINE_FOLDER = "src/contracts/app-baseline/";

    public const string BASELINE_NAME = "the builds before the first tag (14 to 51)";

    public string Verb => "api";

    public async Task<CheckResult> RunAsync(CheckOptions options, CancellationToken ct)
    {
        try
        {
            return await CompareAsync(options, ct);
        }
        catch (ApiCheckCannotRunException e)
        {
            await output.WriteLineAsync($"api: could not run: {e.Message}");
            return CheckResult.CouldNotRun;
        }
        catch (Exception e) when (e is InvalidOperationException or IOException or UnauthorizedAccessException or System.Text.Json.JsonException)
        {
            await output.WriteLineAsync($"api: could not run: {e.Message}");
            return CheckResult.CouldNotRun;
        }
    }

    private async Task<CheckResult> CompareAsync(CheckOptions options, CancellationToken ct)
    {
        var root = options.RepositoryRoot;
        var newPath = Path.Combine(root, SpecCheck.PATH);
        var baselinePath = Path.Combine(root, BASELINE_PATH);
        var newDocument = ReadDocument(newPath, $"Run `{SpecCheck.COMMAND}` to write it.");
        var retired = await releases.IsFirstReleaseOutOfSupportAsync(ct) == true;
        if (retired)
        {
            await output.WriteLineAsync($"api: the builds before the first app-v tag are out of support, so the baseline is not compared. {BASELINE_FOLDER} can be deleted.");
        }
        else if (!File.Exists(baselinePath))
        {
            throw new ApiCheckCannotRunException($"{BASELINE_PATH} is missing. Restore it from main.");
        }

        var ownOpenValues = Path.Combine(root, OpenValues.PATH);
        if (File.Exists(ownOpenValues))
        {
            var ownProblems = OpenValues.Problems(OpenValues.Parse(await File.ReadAllTextAsync(ownOpenValues, ct)), newDocument);
            if (ownProblems.Count > 0)
            {
                throw new ApiCheckCannotRunException($"{OpenValues.PATH} in this checkout can't be used: {string.Join(" ", ownProblems)}");
            }
        }

        var supported = await releases.ListAsync(ct);
        if (supported.Count == 0 && !retired)
        {
            await output.WriteLineAsync("api: no app-v tags found in this clone, so only the baseline is compared. Fetch the tags with `git fetch --tags` to compare the releases.");
        }

        if (retired && supported.Count == 0)
        {
            throw new ApiCheckCannotRunException("no supported release was found in this clone, so there is nothing to compare. Fetch the tags with `git fetch --tags`.");
        }

        var groups = await GroupAsync(root, supported, retired, ct);
        var workFolder = Path.Combine(Path.GetTempPath(), "appcompat-api-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(workFolder);
        try
        {
            var ignoreFile = File.Exists(Path.Combine(root, ACCEPTED_PATH)) ? ACCEPTED_PATH : null;
            var found = new Dictionary<string, (ApiBreak Break, List<string> Builds)>(StringComparer.Ordinal);
            var number = 0;
            foreach (var (group, entries) in groups)
            {
                var problems = OpenValues.Problems(entries, newDocument);
                if (problems.Count > 0)
                {
                    throw new ApiCheckCannotRunException($"{OpenValues.PATH} of {Describe(group)} can't be used: {string.Join(" ", problems)}");
                }

                var oldFile = Path.Combine(workFolder, $"old-{number++}.json");
                await WriteOldDocumentAsync(root, group, entries, oldFile, baselinePath, ct);
                foreach (var found1 in await OasDeltaTool.BreaksAsync(root, oldFile, newPath, ignoreFile, ct))
                {
                    var key = found1.AcceptedLine;
                    if (!found.TryGetValue(key, out var seen))
                    {
                        seen = (found1, []);
                        found[key] = seen;
                    }

                    seen.Builds.AddRange(Named(group));
                }
            }

            return await ReportAsync(found.Values, groups.Count);
        }
        finally
        {
            Directory.Delete(workFolder, recursive: true);
        }
    }

    private static async Task<List<(DocumentGroup Group, IReadOnlyList<OpenValueEntry> Entries)>> GroupAsync(string root, IReadOnlyList<AppRelease> supported, bool retired, CancellationToken ct)
    {
        var groups = new Dictionary<(string?, string?), DocumentGroup>();
        if (!retired)
        {
            var baseline = new DocumentGroup(null, null);
            groups[baseline.Key] = baseline;
        }

        foreach (var release in supported)
        {
            var document = await BlobAsync(root, release.Commit, SpecCheck.PATH, ct);
            var open = document == null ? null : await BlobAsync(root, release.Commit, OpenValues.PATH, ct);
            if (retired && document == null)
            {
                throw new ApiCheckCannotRunException($"App {release.Version} has no {SpecCheck.PATH} at its commit, and the baseline is retired.");
            }

            var group = new DocumentGroup(document, open);
            if (!groups.TryGetValue(group.Key, out var existing))
            {
                existing = group;
                groups[group.Key] = group;
            }

            existing.Add(release.Version);
        }

        var result = new List<(DocumentGroup, IReadOnlyList<OpenValueEntry>)>();
        foreach (var group in groups.Values)
        {
            var entries = group.OpenValues == null ? [] : OpenValues.Parse(await Git.RunAsync(root, ct, "cat-file", "blob", group.OpenValues));
            result.Add((group, entries));
        }

        return result;
    }

    // A release that went out without the file is covered by the baseline (null).
    private static async Task<string?> BlobAsync(string root, string commit, string path, CancellationToken ct)
    {
        var line = (await Git.RunAsync(root, ct, "ls-tree", commit, "--", path)).Trim();
        return line.Length == 0 ? null : line.Split([' ', '\t'], StringSplitOptions.RemoveEmptyEntries)[2];
    }

    private static async Task WriteOldDocumentAsync(string root, DocumentGroup group, IReadOnlyList<OpenValueEntry> entries, string target, string baselinePath, CancellationToken ct)
    {
        var text = group.IsBaseline
            ? await File.ReadAllTextAsync(baselinePath, ct)
            : await Git.RunAsync(root, ct, "cat-file", "blob", group.Document!);
        if (entries.Count > 0)
        {
            var document = JsonNode.Parse(text) ?? throw new ApiCheckCannotRunException($"The phone document of {Describe(group)} is empty.");
            OpenValues.MarkOpen(document, entries);
            text = document.ToJsonString();
        }

        await File.WriteAllTextAsync(target, text, ct);
    }

    private static JsonNode ReadDocument(string path, string fix)
    {
        if (!File.Exists(path))
        {
            throw new ApiCheckCannotRunException($"{Path.GetFileName(path)} is missing. {fix}");
        }

        try
        {
            return JsonNode.Parse(File.ReadAllText(path)) ?? throw new ApiCheckCannotRunException($"{path} is empty. {fix}");
        }
        catch (System.Text.Json.JsonException e)
        {
            throw new ApiCheckCannotRunException($"{path} is not valid JSON: {e.Message} {fix}", e);
        }
    }

    private async Task<CheckResult> ReportAsync(IEnumerable<(ApiBreak Break, List<string> Builds)> found, int compared)
    {
        var breaks = found.OrderBy(f => f.Break.Path, StringComparer.Ordinal).ThenBy(f => f.Break.Method, StringComparer.Ordinal).ToList();
        if (breaks.Count == 0)
        {
            await output.WriteLineAsync($"api: no breaking changes against {compared} distinct documents");
            return CheckResult.Passed;
        }

        var github = Environment.GetEnvironmentVariable("GITHUB_ACTIONS") == "true";
        foreach (var (found1, builds) in breaks)
        {
            var line = $"{found1.Operation}: {found1.Text.Replace('`', '"')}. Breaks {Builds.Describe(builds)}.";
            await output.WriteLineAsync(line);
            await output.WriteLineAsync($"  To accept it on purpose, add this under a `# reason` line to {ACCEPTED_PATH}:");
            await output.WriteLineAsync($"  {found1.AcceptedLine}");
            if (github)
            {
                await output.WriteLineAsync($"::error::{line}");
            }
        }

        return CheckResult.Failed;
    }

    // A release without the document is covered by the baseline, so it is named next to it.
    private static IEnumerable<string> Named(DocumentGroup group)
        => group.IsBaseline ? [.. group.Versions, BASELINE_NAME] : group.Versions;

    private static string Describe(DocumentGroup group) => Builds.Describe(Named(group));
}
