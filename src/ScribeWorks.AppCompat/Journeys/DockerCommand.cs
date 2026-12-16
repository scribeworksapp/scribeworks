using System.Diagnostics;

namespace ScribeWorks.AppCompat.Journeys;

public sealed record DockerResult(int ExitCode, string Output, string Error);

public static class DockerCommand
{
    public static async Task<DockerResult> RunAsync(CancellationToken ct, params string[] arguments)
    {
#pragma warning disable S4036 // docker is looked up on PATH like git and node
        var start = new ProcessStartInfo("docker")
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
#pragma warning restore S4036
        foreach (var argument in arguments)
        {
            start.ArgumentList.Add(argument);
        }

        Process process;
        try
        {
            process = Process.Start(start) ?? throw new JourneyServerException("docker did not start.");
        }
        catch (System.ComponentModel.Win32Exception e)
        {
            throw new JourneyServerException($"docker did not start ({e.Message}). The older-server check needs Docker.");
        }

        using (process)
        {
            var output = process.StandardOutput.ReadToEndAsync(CancellationToken.None);
            var error = process.StandardError.ReadToEndAsync(CancellationToken.None);
            try
            {
                await process.WaitForExitAsync(ct);
            }
            catch (OperationCanceledException)
            {
                process.Kill(entireProcessTree: true);
                throw;
            }

            return new DockerResult(process.ExitCode, await output, (await error).Trim());
        }
    }
}
