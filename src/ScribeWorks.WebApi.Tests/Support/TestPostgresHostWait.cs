namespace ScribeWorks.WebApi.Tests.Support;

internal static class TestPostgresHostWait
{
    public static readonly TimeSpan DefaultJoinTimeout = TimeSpan.FromSeconds(60);

    public static async Task AwaitSignalOrHostFaultAsync(
        Task signal,
        Task hostStartup,
        string hostLabel,
        TestPostgresHostWaitBudget budget,
        CancellationToken cancellationToken = default)
    {
        while (true)
        {
            cancellationToken.ThrowIfCancellationRequested();
            budget.ThrowIfExpired(hostLabel);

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

    public static async Task AwaitSignalOrHostFaultAsync(
        Task signal,
        Task hostStartup,
        string hostLabel,
        TimeSpan timeout,
        CancellationToken cancellationToken = default)
    {
        var started = Environment.TickCount64;
        while (true)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (Environment.TickCount64 - started > timeout.TotalMilliseconds)
            {
                throw new InvalidOperationException(
                    $"Timed out after {timeout} waiting for {hostLabel} to reach the expected synchronization point.");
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

    public static Task AwaitTaskAsync(
        Task task,
        string label,
        CancellationToken cancellationToken = default)
        => AwaitTaskAsync(task, label, DefaultJoinTimeout, cancellationToken);

    public static async Task AwaitTaskAsync(
        Task task,
        string label,
        TestPostgresHostWaitBudget budget,
        CancellationToken cancellationToken = default)
    {
        while (!task.IsCompleted)
        {
            cancellationToken.ThrowIfCancellationRequested();
            budget.ThrowIfExpired(label);
            await Task.Yield();
        }

        await task.ConfigureAwait(false);
    }

    public static async Task AwaitTaskAsync(
        Task task,
        string label,
        TimeSpan timeout,
        CancellationToken cancellationToken = default)
    {
        var started = Environment.TickCount64;
        while (!task.IsCompleted)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (Environment.TickCount64 - started > timeout.TotalMilliseconds)
            {
                throw new InvalidOperationException($"{label} did not finish within {timeout}.");
            }

            await Task.Yield();
        }

        await task.ConfigureAwait(false);
    }

    public static Task JoinTeardownAsync(
        Task task,
        string teardownLabel,
        TestPostgresHostWaitBudget budget)
        => AwaitTaskAsync(task, teardownLabel, budget);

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
}