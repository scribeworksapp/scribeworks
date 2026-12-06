namespace ScribeWorks.WebApi.Tests.Support;

internal static class TestPostgresHostWait
{
    public static async Task AwaitSignalOrHostFaultAsync(
        Task signal,
        Task hostStartup,
        string hostLabel,
        CancellationToken cancellationToken = default)
    {
        while (true)
        {
            cancellationToken.ThrowIfCancellationRequested();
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