using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Live.Access;

// Every 60 s, re-checks the caller of every LiveHub connection on this instance and aborts the ones that may no longer be
// connected (contract L3): their person is gone or rejected, or their device session ended or expired. That covers what no
// request reports at once: a rejection, a device session that lapsed, or an end on another instance. A failed round, or a
// connection whose check fails, is logged and left for the next round, so the host never stops.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed partial class HubSessionSweep(
    HubConnections connections,
    IHubSessionCheck check,
    TimeProvider clock,
    ILogger<HubSessionSweep> logger) : BackgroundService
{
    public static readonly TimeSpan PERIOD = TimeSpan.FromSeconds(60);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(PERIOD, clock);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await SweepAsync();
            }
            catch (Exception e)
            {
                LogRoundFailed(e);
            }
        }
    }

    private async Task SweepAsync()
    {
        foreach (var connection in connections.Snapshot())
        {
            try
            {
                if (connection.User is not { } caller || !await check.AllowsAsync(caller))
                {
                    connection.Abort();
                }
            }
            catch (Exception e)
            {
                LogConnectionFailed(e, connection.ConnectionId);
            }
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "The hub session sweep failed; trying again next round")]
    private partial void LogRoundFailed(Exception exception);

    [LoggerMessage(Level = LogLevel.Warning, Message = "The hub session sweep could not check connection {ConnectionId}; leaving it open this round")]
    private partial void LogConnectionFailed(Exception exception, string connectionId);
}
