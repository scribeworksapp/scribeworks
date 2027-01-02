using System.Collections.Concurrent;
using System.Diagnostics;

namespace ScribeWorks.AppCompat.Journeys;

// This checkout's server: ScribeWorks.WebApi.dll from AppCompat's own output folder (the project reference puts it there),
// on a free port, with its database and audio in a temporary folder that goes when the server does.
public sealed class CheckoutServer : JourneyServer
{
    private readonly Process _process;
    private readonly string _folder;

    private CheckoutServer(Uri address, TestAccount account, Process process, string folder)
        : base("this checkout", address, account.Email, account.Password)
    {
        _process = process;
        _folder = folder;
    }

    public int ProcessId => _process.Id;

    public string DataFolder => _folder;

    public static async Task<CheckoutServer> StartAsync(TimeProvider clock, CancellationToken ct)
    {
        var dll = Path.Combine(AppContext.BaseDirectory, "ScribeWorks.WebApi.dll");
        if (!File.Exists(dll))
        {
            throw new JourneyServerException($"{dll} is missing, so this checkout's server can't start.");
        }

        var folder = Path.Combine(Path.GetTempPath(), "appcompat-server-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        var address = new Uri($"http://127.0.0.1:{FreePort.Find()}");
        var account = TestAccount.Random();
        // Environment.ProcessPath is AppCompat's own launcher under `dotnet run`, not dotnet. dotnet sets DOTNET_HOST_PATH for its children.
#pragma warning disable S4036 // dotnet is looked up on PATH like git and node
        var start = new ProcessStartInfo(Environment.GetEnvironmentVariable("DOTNET_HOST_PATH") is { Length: > 0 } host ? host : "dotnet")
        {
            WorkingDirectory = AppContext.BaseDirectory,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
#pragma warning restore S4036
        start.ArgumentList.Add(dll);
        start.Environment["ASPNETCORE_URLS"] = address.ToString();
        start.Environment["SCRIBEWORKS_PUBLIC_URL"] = address.ToString().TrimEnd('/');
        start.Environment["SCRIBEWORKS_DB_PATH"] = Path.Combine(folder, "scribe-works.db");
        // Without this, uploads answer 500 because /data does not exist.
        start.Environment["SCRIBEWORKS_BLOB_PATH"] = Path.Combine(folder, "blobs");
        // A check is not someone using the app: nothing listens there, so nothing is counted in ShipLean.
        start.Environment["Findings__Collector"] = "http://127.0.0.1:9/v1/findings";
        foreach (var (key, value) in account.Environment)
        {
            start.Environment[key] = value;
        }

        var log = new ConcurrentQueue<string>();
        Process? process = null;
        try
        {
            process = Process.Start(start) ?? throw new JourneyServerException("dotnet did not start.");
            process.OutputDataReceived += (_, e) => Remember(log, e.Data);
            process.ErrorDataReceived += (_, e) => Remember(log, e.Data);
            process.BeginOutputReadLine();
            process.BeginErrorReadLine();
            var running = process;
            var problem = await HealthWait.UntilHealthyAsync(
                address,
                TimeSpan.FromSeconds(90),
                clock,
                () => running.HasExited ? $"The server exited with code {running.ExitCode}." : null,
                ct);
            if (problem != null)
            {
                throw new JourneyServerException($"{problem} Its last output: {string.Join(" | ", log.TakeLast(10))}");
            }

            return new CheckoutServer(address, account, process, folder);
        }
        catch
        {
            Stop(process, folder);
            throw;
        }
    }

    protected override ValueTask StopAsync()
    {
        Stop(_process, _folder);
        return ValueTask.CompletedTask;
    }

    private static void Remember(ConcurrentQueue<string> log, string? line)
    {
        if (line == null)
        {
            return;
        }

        log.Enqueue(line);
        while (log.Count > 40 && log.TryDequeue(out _))
        {
            // keep the last lines only
        }
    }

    private static void Stop(Process? process, string folder)
    {
        if (process != null)
        {
            try
            {
                if (!process.HasExited)
                {
                    process.Kill(entireProcessTree: true);
                    process.WaitForExit(10_000);
                }
            }
            catch (InvalidOperationException)
            {
                // already gone
            }

            process.Dispose();
        }

        try
        {
            Directory.Delete(folder, recursive: true);
        }
        catch (DirectoryNotFoundException)
        {
            // never made
        }
    }
}
