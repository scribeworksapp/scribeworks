namespace ScribeWorks.AppCompat.Checks;

// The verb dispatcher. With no verb it runs spec --check, api and journeys, all three even when one fails (K3).
// The highest result wins; a check only returns its own.
public sealed class CheckRunner(IEnumerable<ICheck> checks, TextWriter output)
{
    private readonly Dictionary<string, ICheck> _byVerb = checks.ToDictionary(c => c.Verb, StringComparer.Ordinal);

    public async Task<int> RunAsync(string[] args, string repositoryRoot, CancellationToken ct)
    {
        var (verb, options, error) = Verbs.Parse(args, repositoryRoot);
        if (options == null)
        {
            await output.WriteLineAsync(error);
            return (int)CheckResult.CouldNotRun;
        }

        if (verb == null)
        {
            return (int)await RunAllAsync(options, ct);
        }

        if (!_byVerb.TryGetValue(verb, out var check))
        {
            await output.WriteLineAsync($"Unknown verb '{verb}'. Verbs: {string.Join(", ", _byVerb.Keys.Order(StringComparer.Ordinal))}.");
            return (int)CheckResult.CouldNotRun;
        }

        return (int)await RunOneAsync(check, options, ct);
    }

    private async Task<CheckResult> RunAllAsync(CheckOptions options, CancellationToken ct)
    {
        var worst = CheckResult.Passed;
        foreach (var verb in Verbs.Names)
        {
            var check = _byVerb[verb];
            var result = await RunOneAsync(check, verb == "spec" ? options with { CheckOnly = true } : options, ct);
            worst = (CheckResult)Math.Max((int)worst, (int)result);
        }

        return worst;
    }

    private async Task<CheckResult> RunOneAsync(ICheck check, CheckOptions options, CancellationToken ct)
    {
        try
        {
            return await check.RunAsync(options, ct);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            await output.WriteLineAsync($"{check.Verb}: could not run: {e.Message}");
            return CheckResult.CouldNotRun;
        }
    }
}
