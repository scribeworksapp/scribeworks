using System.Diagnostics;
using System.Text.Json;
using ScribeWorks.AppCompat.Checks;

namespace ScribeWorks.AppCompat.Journeys;

// Runs `node <file>` with K5's settings and a time limit, and reads the report from the last line of stdout.
public sealed class NodeJourneyRunner(JourneySettings settings, TimeProvider clock) : IJourneyRunner
{
    public async Task<JourneyOutcome> RunAsync(string file, JourneyLogin login, bool older, CancellationToken ct)
    {
#pragma warning disable S4036 // node is looked up on PATH like git and docker
        var start = new ProcessStartInfo(settings.Node)
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
#pragma warning restore S4036
        start.ArgumentList.Add(file);
        start.Environment["SCRIBEWORKS_JOURNEY_SERVER"] = login.Server.ToString().TrimEnd('/');
        start.Environment["SCRIBEWORKS_JOURNEY_CODE"] = login.Code;
        start.Environment["SCRIBEWORKS_JOURNEY_VERIFIER"] = login.Verifier;
        if (older)
        {
            start.Environment["SCRIBEWORKS_JOURNEY_OLDER"] = "1";
        }
        else
        {
            start.Environment.Remove("SCRIBEWORKS_JOURNEY_OLDER");
        }

        Process process;
        try
        {
            process = Process.Start(start) ?? throw new InvalidOperationException("node did not start.");
        }
        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            return JourneyOutcome.CouldNotRun($"node did not start ({e.Message}). The journey files need Node 22 or later.");
        }

        using (process)
        {
            var output = process.StandardOutput.ReadToEndAsync(CancellationToken.None);
            var error = process.StandardError.ReadToEndAsync(CancellationToken.None);
            using var limit = new CancellationTokenSource(settings.Timeout, clock);
            using var either = CancellationTokenSource.CreateLinkedTokenSource(ct, limit.Token);
            try
            {
                await process.WaitForExitAsync(either.Token);
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                process.Kill(entireProcessTree: true);
                await process.WaitForExitAsync(CancellationToken.None);
                return JourneyOutcome.CouldNotRun($"{Path.GetFileName(file)} did not finish within {settings.Timeout.TotalSeconds:0} seconds and was stopped.{Tail(await error)}");
            }
            catch (OperationCanceledException)
            {
                process.Kill(entireProcessTree: true);
                throw;
            }

            return Read(file, process.ExitCode, await output, await error);
        }
    }

    private static JourneyOutcome Read(string file, int exitCode, string output, string error)
    {
        var last = output.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).LastOrDefault();
        if (last == null)
        {
            return JourneyOutcome.CouldNotRun($"{Path.GetFileName(file)} printed no report (exit code {exitCode}).{Tail(error)}");
        }

        JourneyReport report;
        try
        {
            report = JourneyReport.Parse(last);
        }
        catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException or FormatException)
        {
            return JourneyOutcome.CouldNotRun($"The last line of {Path.GetFileName(file)}'s output is not a report (exit code {exitCode}): {e.Message}.{Tail(error)}");
        }

        if (report.Protocol != JourneyReport.SUPPORTED_PROTOCOL)
        {
            return JourneyOutcome.CouldNotRun($"{Path.GetFileName(file)} reports protocol {report.Protocol}, and this check reads protocol {JourneyReport.SUPPORTED_PROTOCOL}.");
        }

        // K3: the highest wins. Exit code 2 is "could not run" whatever the steps say, and a non-zero exit with no failed step is no pass.
        if (exitCode == (int)CheckResult.CouldNotRun)
        {
            return JourneyOutcome.CouldNotRun($"{Path.GetFileName(file)} exited with code 2.{Tail(error)}");
        }

        if (exitCode != 0 && !report.Failed.Any())
        {
            return JourneyOutcome.CouldNotRun($"{Path.GetFileName(file)} exited with code {exitCode} but reported no failed step.{Tail(error)}");
        }

        return JourneyOutcome.Ran(report);
    }

    private static string Tail(string error)
    {
        var lines = error.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).TakeLast(8).ToList();
        return lines.Count == 0 ? "" : " Its last lines on stderr: " + string.Join(" | ", lines);
    }
}
