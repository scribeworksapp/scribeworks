using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Live.Access;
using StackExchange.Redis;

namespace ScribeWorks.WebApi.Features.Live.Scale;

// Receives the device-session ends every instance publishes (SessionEndPublisher, this one's own included, which finds nothing
// left to abort) and aborts this instance's connections of that session. Does nothing with SCRIBEWORKS_REDIS_URL unset.
//
// The first subscribe is awaited on start, so an instance that serves requests already hears ends from the others. A Redis
// that can't be reached then doesn't stop the host: the failure is logged and the subscribe retried every RETRY_DELAY, and
// HubSessionSweep covers the gap. Once subscribed, StackExchange.Redis restores the subscription after a reconnect.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed partial class SessionEndSubscriber(
    LiveRedis redis,
    DeviceConnections connections,
    TimeProvider clock,
    ILogger<SessionEndSubscriber> logger) : BackgroundService
{
    public static readonly TimeSpan RETRY_DELAY = TimeSpan.FromSeconds(10);

    private bool _subscribed;

    public override async Task StartAsync(CancellationToken cancellationToken)
    {
        if (!redis.IsSet)
        {
            return;
        }
        _subscribed = await TrySubscribeAsync();
        await base.StartAsync(cancellationToken);
    }

    // Retries a first subscribe that failed on start.
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!_subscribed)
        {
            await Task.Delay(RETRY_DELAY, clock, stoppingToken);
            _subscribed = await TrySubscribeAsync();
        }
    }

    private async Task<bool> TrySubscribeAsync()
    {
        try
        {
            var subscriber = await redis.SubscriberAsync();
            var queue = await subscriber.SubscribeAsync(redis.SessionEndsChannel);
            queue.OnMessage(Handle);
            return true;
        }
        catch (Exception e)
        {
            LogSubscribeFailed(e, RETRY_DELAY.TotalSeconds);
            return false;
        }
    }

    private void Handle(ChannelMessage message)
    {
        if (Guid.TryParse(message.Message.ToString(), out var sessionId))
        {
            connections.AbortHere(sessionId);
        }
        else
        {
            LogUnreadable(message.Message.ToString());
        }
    }

    [LoggerMessage(Level = LogLevel.Error,
        Message = "Could not subscribe to device-session ends from other instances; retrying in {Seconds} s, and the hub sweep aborts their connections meanwhile")]
    private partial void LogSubscribeFailed(Exception exception, double seconds);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Ignored a device-session end that is not a session id: {Message}")]
    private partial void LogUnreadable(string message);
}
