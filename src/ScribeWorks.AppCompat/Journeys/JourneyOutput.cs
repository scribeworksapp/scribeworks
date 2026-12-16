using ScribeWorks.AppCompat.Checks;

namespace ScribeWorks.AppCompat.Journeys;

// What the check says about one run: a line for the file, then each failed step with its detail and its calls.
public sealed class JourneyOutput(TextWriter output, JourneySettings settings)
{
    private const string HOW_TO_BUILD = "Build this checkout's: from src, `pnpm install --frozen-lockfile --filter scribe-works-mobile...`, then from src/ScribeWorks.Mobile, `pnpm journey:build`.";

    public async Task<CheckResult> ReportAsync(JourneyFile file, string server, JourneyOutcome outcome)
    {
        if (outcome.Report == null)
        {
            await ErrorAsync($"journeys: {file.Short} (builds {file.BuildList}) could not run on {server}: {outcome.Problem}");
            return CheckResult.CouldNotRun;
        }

        var failed = outcome.Report.Failed.ToList();
        var steps = outcome.Report.Steps;
        await output.WriteLineAsync($"  {file.Short}  builds {file.BuildList}  on {server}: {(failed.Count == 0 ? "passed" : "FAILED")} ({steps.Count - failed.Count} of {steps.Count} steps)");
        foreach (var step in steps.Where(s => s.PassedThroughOlderServer))
        {
            await output.WriteLineAsync($"    step '{step.Name}' passed through olderServer: the server has no such endpoint, and the app copes");
        }

        foreach (var step in failed)
        {
            var calls = string.Join(", ", step.Calls.Select(c => $"{c.Method} {c.Path} {c.Status}"));
            await ErrorAsync($"journeys: step '{step.Name}' failed on {server} for builds {file.BuildList}: {step.Detail ?? "no detail"}. Calls: {(calls.Length == 0 ? "none" : calls)}");
        }

        return failed.Count == 0 ? CheckResult.Passed : CheckResult.Failed;
    }

    public async Task ErrorAsync(string message)
        => await output.WriteLineAsync(settings.GitHubActions ? $"::error::{message}" : message);

    public async Task NoFileToRunAsync() => await ErrorAsync($"journeys: no journey file ran. {HOW_TO_BUILD}");

    public async Task NotBuiltAsync(string file)
        => await NoteAsync($"journeys: {file} is not built, so this checkout's own client is not run. {HOW_TO_BUILD}");

    public async Task NoteAsync(string message) => await output.WriteLineAsync(message);
}
