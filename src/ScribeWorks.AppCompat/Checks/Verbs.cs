namespace ScribeWorks.AppCompat.Checks;

// Reads the command line (K3). Returns an error text for anything it doesn't know, so the dispatcher can exit with 2.
public static class Verbs
{
    public static IReadOnlyList<string> Names { get; } = ["spec", "api", "journeys"];

    public static (string? Verb, CheckOptions? Options, string? Error) Parse(string[] args, string repositoryRoot)
    {
        var verb = args.Length > 0 && !args[0].StartsWith("--", StringComparison.Ordinal) ? args[0] : null;
        var options = new CheckOptions(repositoryRoot);
        var rest = args.Skip(verb == null ? 0 : 1).ToList();
        while (rest.Count > 0)
        {
            var flag = rest[0];
            rest.RemoveAt(0);
            switch (flag)
            {
                case "--check":
                    options = options with { CheckOnly = true };
                    break;
                case "--old-servers":
                    options = options with { OldServers = true };
                    break;
                case "--server" when rest.Count > 0 && Uri.TryCreate(rest[0], UriKind.Absolute, out var server):
                    options = options with { Server = server };
                    rest.RemoveAt(0);
                    break;
                default:
                    return (verb, null, $"Unknown or incomplete option '{flag}'. Options: --check, --server <url>, --old-servers.");
            }
        }

        return (verb, options, null);
    }
}
