using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Live.Scale;

// Tells the other instances that a device session ended, so each aborts the hub connections that session opened there
// (SessionEndSubscriber). DeviceConnections calls it after aborting this instance's own. With SCRIBEWORKS_REDIS_URL unset there
// is only this instance, and it does nothing.
//
// Publish returns at once and never throws, because ending a session that committed must not fail on a socket elsewhere.
// Redis pub/sub is at most once and a failed publish is only logged: HubSessionSweep aborts what a lost message left within a
// minute.
[RegisterSingleton(Concrete = true)]
public sealed partial class SessionEndPublisher(LiveRedis redis, ILogger<SessionEndPublisher> logger)
{
    public void Publish(Guid sessionId)
    {
        if (redis.IsSet)
        {
            _ = PublishAsync(sessionId);
        }
    }

    private async Task PublishAsync(Guid sessionId)
    {
        try
        {
            var subscriber = await redis.SubscriberAsync();
            await subscriber.PublishAsync(redis.SessionEndsChannel, sessionId.ToString("D"));
        }
        catch (Exception e)
        {
            LogPublishFailed(e, sessionId);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning,
        Message = "Could not tell the other instances that device session {SessionId} ended; the hub sweep aborts its connections there")]
    private partial void LogPublishFailed(Exception exception, Guid sessionId);
}
