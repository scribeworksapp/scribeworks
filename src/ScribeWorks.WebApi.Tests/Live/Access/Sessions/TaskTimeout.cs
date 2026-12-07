namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

internal static class TaskTimeout
{
    public static async Task<T> AwaitAsync<T>(Task<T> task, TimeSpan timeout, string timeoutMessage, CancellationToken cancellationToken = default)
    {
        var delay = Task.Delay(timeout, cancellationToken);
        if (await Task.WhenAny(task, delay) != task)
        {
            throw new TimeoutException(timeoutMessage);
        }
        cancellationToken.ThrowIfCancellationRequested();
        return await task;
    }

    public static async Task AwaitAsync(Task task, TimeSpan timeout, string timeoutMessage, CancellationToken cancellationToken = default)
    {
        var delay = Task.Delay(timeout, cancellationToken);
        if (await Task.WhenAny(task, delay) != task)
        {
            throw new TimeoutException(timeoutMessage);
        }
        cancellationToken.ThrowIfCancellationRequested();
        await task;
    }

    public static Task<T> AwaitAsync<T>(Task<T> task, TimeSpan timeout, CancellationToken cancellationToken = default)
        => AwaitAsync(task, timeout, $"The task did not complete within {timeout.TotalSeconds} s", cancellationToken);

    public static Task AwaitAsync(Task task, TimeSpan timeout, CancellationToken cancellationToken = default)
        => AwaitAsync(task, timeout, $"The task did not complete within {timeout.TotalSeconds} s", cancellationToken);
}
