namespace ScribeWorks.WebApi.Tests.Support;

internal static class TestPostgresHostWait
{
    public static readonly TimeSpan DefaultJoinTimeout = TimeSpan.FromSeconds(60);

    public static async Task AwaitSignalOrHostFaultAsync(
        Task signal,
        Task hostStartup,
        string hostLabel,
        TimeSpan? timeout = null,
        CancellationToken cancellationToken = default)
    {
        var started = Environment.TickCount64;
        var limit = timeout ?? DefaultJoinTimeout;
        while (true)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (Environment.TickCount64 - started > limit.TotalMilliseconds)
            {
                throw new InvalidOperationException(
                    $"Timed out after {limit} waiting for {hostLabel} to reach the expected synchronization point.");
            }

            if (hostStartup.IsCompleted)
            {
                ThrowIfHostStartupCompleted(hostStartup, hostLabel);
            }

            if (signal.IsCompleted)
            {
                await signal.ConfigureAwait(false);
                return;
            }

            await Task.Yield();
        }
    }

    public static async Task AwaitTaskAsync(Task task, string label, TimeSpan? timeout = null, CancellationToken cancellationToken = default)
    {
        var started = Environment.TickCount64;
        var limit = timeout ?? DefaultJoinTimeout;
        while (!task.IsCompleted)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (Environment.TickCount64 - started > limit.TotalMilliseconds)
            {
                throw new InvalidOperationException($"{label} did not finish within {limit}.");
            }

            await Task.Yield();
        }

        await task.ConfigureAwait(false);
    }

    public static void ThrowIfHostStartupCompleted(Task hostStartup, string hostLabel)
    {
        if (!hostStartup.IsCompleted)
        {
            return;
        }

        if (hostStartup.IsFaulted)
        {
            var fault = hostStartup.Exception?.GetBaseException()
                ?? new InvalidOperationException($"{hostLabel} startup failed before the expected synchronization point.");
            throw new InvalidOperationException(
                $"{hostLabel} startup failed before the expected synchronization point.",
                fault);
        }

        if (hostStartup.IsCanceled)
        {
            throw new InvalidOperationException($"{hostLabel} startup was canceled before the expected synchronization point.");
        }

        throw new InvalidOperationException($"{hostLabel} finished startup before the expected synchronization point.");
    }

    public static async Task JoinTeardownIgnoringFaultsAsync(Task task, string teardownLabel)
    {
        try
        {
            await AwaitTaskAsync(task, teardownLabel);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _ = ex;
        }
    }
}