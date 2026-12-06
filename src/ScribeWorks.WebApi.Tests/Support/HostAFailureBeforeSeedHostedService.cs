using Microsoft.Extensions.Hosting;

namespace ScribeWorks.WebApi.Tests.Support;

internal sealed class HostAFailureBeforeSeedHostedService : IHostedService
{
    internal const string FailureMessage = "Intentional host A startup failure before built-in seed for serialize-test fault injection.";

    public Task StartAsync(CancellationToken cancellationToken)
        => throw new InvalidOperationException(FailureMessage);

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}