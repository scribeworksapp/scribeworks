using Agoda.IoC.Core;
using StackExchange.Redis;

namespace ScribeWorks.WebApi.Features.Live.Scale;

// The Redis that SCRIBEWORKS_REDIS_URL names, for what live updates share between instances beyond the SignalR backplane:
// device-session ends (SessionEndPublisher, SessionEndSubscriber). The setting is read when this is first resolved, so a
// test host's config override is honoured; unset, IsSet is false and nothing connects.
//
// Every channel here starts with Prefix: the connection string's channelPrefix, else "scribeworks", the prefix the
// backplane's channels get too (LiveScale).
[RegisterSingleton(Concrete = true)]
public sealed class LiveRedis : IDisposable
{
    public const string REDIS_URL_SETTING = "SCRIBEWORKS_REDIS_URL";

    public const string DEFAULT_PREFIX = "scribeworks";

    private readonly Lazy<Task<ConnectionMultiplexer>>? _connection;

    // The connection once it has been made, for Dispose.
    private ConnectionMultiplexer? _connected;

    public LiveRedis(IConfiguration configuration)
    {
        if (UrlOf(configuration) is not { } url)
        {
            Prefix = DEFAULT_PREFIX;
            return;
        }
        var options = ConfigurationOptions.Parse(url);
        Prefix = PrefixOf(options);
        // The channel names below carry the prefix themselves; StackExchange.Redis would glue it on with no separator.
        options.ChannelPrefix = default;
        // A Redis that is down when the app starts is retried in the background rather than failing the host.
        options.AbortOnConnectFail = false;
        _connection = new Lazy<Task<ConnectionMultiplexer>>(() => ConnectionMultiplexer.ConnectAsync(options));
    }

    public bool IsSet => _connection != null;

    public string Prefix { get; }

    public RedisChannel SessionEndsChannel => RedisChannel.Literal($"{Prefix}:device-session-ended");

    public static string? UrlOf(IConfiguration configuration)
        => configuration[REDIS_URL_SETTING] is { } url && !string.IsNullOrWhiteSpace(url) ? url : null;

    public static string PrefixOf(ConfigurationOptions options)
        => options.ChannelPrefix is { IsNullOrEmpty: false } prefix ? prefix.ToString() : DEFAULT_PREFIX;

    public async Task<ISubscriber> SubscriberAsync()
    {
        if (_connection == null)
        {
            throw new InvalidOperationException($"{REDIS_URL_SETTING} is not set.");
        }
        _connected = await _connection.Value;
        return _connected.GetSubscriber();
    }

    // IDisposable, not IAsyncDisposable: a host disposed synchronously (WebApplicationFactory.Dispose) refuses a singleton
    // that is only IAsyncDisposable.
    public void Dispose() => _connected?.Dispose();
}
