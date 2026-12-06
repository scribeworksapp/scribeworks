using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Live.Access;
using StackExchange.Redis;

namespace ScribeWorks.WebApi.Features.Live.Scale;

// Receives the device-session ends every instance publishes (SessionEndPublisher, this one's own included, which finds nothing
// left to abort) and aborts this instance's connections of that session. Does nothing with SCRIBEWORKS_REDIS_URL unset.
//
// Subscribes once, from ExecuteAsync, so a Redis that is down never holds up the host. The handler overload is used on
// purpose: StackExchange.Redis keeps that subscription and sends it again once it reconnects, whereas retrying the queue
// overload would leave one unread queue behind per failed attempt. A failure of the first subscribe is logged, and
// HubSessionSweep covers the gap.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed partial class SessionEndSubscriber(
    LiveRedis redis,
    DeviceConnections connections,
    ILogger<SessionEndSubscriber> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!redis.IsSet)
        {
            return;
        }
        try
        {
            var subscriber = await redis.SubscriberAsync();
            await subscriber.SubscribeAsync(redis.SessionEndsChannel, Handle);
        }
        catch (Exception e)
        {
            LogSubscribeFailed(e);
        }
    }

    private void Handle(RedisChannel channel, RedisValue message)
    {
        if (Guid.TryParse(message.ToString(), out var sessionId))
        {
            connections.AbortHere(sessionId);
        }
        else
        {
            LogUnreadable(message.ToString());
        }
    }

    [LoggerMessage(Level = LogLevel.Error,
        Message = "Could not subscribe to device-session ends from other instances; the hub sweep aborts their connections meanwhile")]
    private partial void LogSubscribeFailed(Exception exception);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Ignored a device-session end that is not a session id: {Message}")]
    private partial void LogUnreadable(string message);
}
