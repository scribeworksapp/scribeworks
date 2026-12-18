using System.Diagnostics;

namespace ScribeWorks.AppCompat.AppReleases;

public static class Git
{
    public static async Task<string> RunAsync(string workingFolder, CancellationToken ct, params string[] arguments)
    {
#pragma warning disable S4036 // git is looked up on PATH like every developer tool here
        var start = new ProcessStartInfo("git")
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

        using var process = Process.Start(start) ?? throw new InvalidOperationException("git did not start.");
        var output = process.StandardOutput.ReadToEndAsync(ct);
        var error = process.StandardError.ReadToEndAsync(ct);
        await process.WaitForExitAsync(ct);
        if (process.ExitCode != 0)
        {
            throw new InvalidOperationException($"git {string.Join(' ', arguments)} failed: {(await error).Trim()}");
        }

        return await output;
    }
}
