using System.Diagnostics;
using System.Text.Json;

namespace ScribeWorks.AppCompat.Api;

// OasDelta, pinned in dotnet-tools.json and started through `dotnet tool run`. Its JSON output is the only thing read.
public static class OasDeltaTool
{
    public const string RESTORE_COMMAND = "dotnet tool restore";

    private const int ERROR_LEVEL = 3;

    public static async Task<IReadOnlyList<ApiBreak>> BreaksAsync(string repositoryRoot, string baseFile, string revisionFile, string? ignoreFile, CancellationToken ct)
    {
        var arguments = new List<string> { "tool", "run", "oasdelta", "--", "breaking", baseFile, revisionFile, "--fail-on", "ERR", "-f", "json" };
        if (ignoreFile != null)
        {
            arguments.AddRange(["--err-ignore", ignoreFile]);
        }

        var (exitCode, output, error) = await RunAsync(repositoryRoot, arguments, ct);
        return Interpret(exitCode, output, error);
    }

    // Exit 1 means breaks were found. Exit 1 with none parsed, or any other non-zero exit, is a failure to run, never a pass.
    public static IReadOnlyList<ApiBreak> Interpret(int exitCode, string output, string error)
    {
        if (!TryParse(output, out var breaks) || exitCode > 1 || (exitCode == 1 && breaks.Count == 0))
        {
            throw new ApiCheckCannotRunException($"OasDelta did not run (exit {exitCode}). Run `{RESTORE_COMMAND}` and try again. {FirstLine(error, output)}".TrimEnd());
        }

        return exitCode == 0 ? [] : breaks;
    }

    private static bool TryParse(string output, out List<ApiBreak> breaks)
    {
        breaks = [];
        try
        {
            using var document = JsonDocument.Parse(output);
            if (document.RootElement.ValueKind != JsonValueKind.Array)
            {
                return false;
            }

            breaks = document.RootElement.EnumerateArray()
                .Where(e => e.GetProperty("level").GetInt32() >= ERROR_LEVEL)
                .Select(e => new ApiBreak(
                    e.GetProperty("operation").GetString()!,
                    e.GetProperty("path").GetString()!,
                    e.GetProperty("text").GetString()!,
                    e.GetProperty("id").GetString()!))
                .ToList();
            return true;
        }
        catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException)
        {
            return false;
        }
    }

    private static string FirstLine(string error, string output)
    {
        var text = string.IsNullOrWhiteSpace(error) ? output : error;
        return text.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).FirstOrDefault() ?? "";
    }

    private static async Task<(int ExitCode, string Output, string Error)> RunAsync(string workingFolder, IEnumerable<string> arguments, CancellationToken ct)
    {
#pragma warning disable S4036 // dotnet is looked up on PATH like every developer tool here
        var start = new ProcessStartInfo("dotnet")
        {
            WorkingDirectory = workingFolder,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
#pragma warning restore S4036
        foreach (var argument in arguments)
        {
            start.ArgumentList.Add(argument);
        }

        try
        {
            using var process = Process.Start(start) ?? throw new ApiCheckCannotRunException("dotnet did not start.");
            var output = process.StandardOutput.ReadToEndAsync(ct);
            var error = process.StandardError.ReadToEndAsync(ct);
            await process.WaitForExitAsync(ct);
            return (process.ExitCode, await output, await error);
        }
        catch (System.ComponentModel.Win32Exception e)
        {
            throw new ApiCheckCannotRunException($"dotnet could not be started: {e.Message}", e);
        }
    }
}
