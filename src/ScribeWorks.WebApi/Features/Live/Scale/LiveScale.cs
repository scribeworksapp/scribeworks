using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.StackExchangeRedis;
using StackExchange.Redis;

namespace ScribeWorks.WebApi.Features.Live.Scale;

// More than one instance: with SCRIBEWORKS_REDIS_URL set, LiveHub's group sends fan out through the Redis backplane, so an
// event raised on one instance reaches a person connected to another. Unset, they stay in this process.
//
// The choice is made when the lifetime manager is first resolved, not here, so a test host's config override is honoured
// (AGENTS.md: config is read at run time). That is why this registers HubLifetimeManager<LiveHub> itself rather than calling
// AddStackExchangeRedis, which decides at registration. The backplane's channels get the connection string's channelPrefix,
// else "scribeworks", the same prefix LiveRedis puts on the device-session-end channel.
public static class LiveScale
{
    public static ISignalRServerBuilder AddLiveScale(this ISignalRServerBuilder signalR)
    {
        signalR.Services.AddOptions<RedisOptions>().Configure<IConfiguration>((options, configuration) =>
        {
            if (LiveRedis.UrlOf(configuration) is { } url)
            {
                options.Configuration = ConfigurationOptions.Parse(url);
                options.Configuration.ChannelPrefix = RedisChannel.Literal(LiveRedis.PrefixOf(options.Configuration));
            }
        });
        signalR.Services.AddSingleton<HubLifetimeManager<LiveHub>>(provider =>
            LiveRedis.UrlOf(provider.GetRequiredService<IConfiguration>()) is null
                ? ActivatorUtilities.CreateInstance<DefaultHubLifetimeManager<LiveHub>>(provider)
                : ActivatorUtilities.CreateInstance<RedisHubLifetimeManager<LiveHub>>(provider));
        return signalR;
    }
}
