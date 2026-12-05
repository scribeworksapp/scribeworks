using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Live.Scale;
using StackExchange.Redis;

namespace ScribeWorks.WebApi.Features.Events;

// The one Redis connection for the event queue and the retry schedule, made from SCRIBEWORKS_REDIS_URL the first time something
// needs it. Nothing connects while the setting is empty. A Redis that is down is retried in the background, and commands fail
// at once instead of waiting, so a caller can log and carry on. ReportDown logs at most one warning a minute.
[RegisterSingleton(Concrete = true)]
public sealed class RedisConnection : IDisposable
{
    public const string DEFAULT_KEY_PREFIX = "scribeworks";

    private static readonly TimeSpan WarnEvery = TimeSpan.FromMinutes(1);

    private readonly IConfiguration _configuration;
    private readonly Lock _lock = new();
    private Task<ConnectionMultiplexer>? _connection;
    private DateTimeOffset? _lastWarning;

    public RedisConnection(IConfiguration configuration, TimeProvider clock, ILogger<RedisConnection> logger)
    {
        _configuration = configuration;
        Clock = clock;
        Logger = logger;
    }

    public TimeProvider Clock { get; }

    public ILogger<RedisConnection> Logger { get; }

    // Starts every key. The connection string's channelPrefix, else "scribeworks" (the way LiveRedis names its channels), so
    // several deployments or tests can share one Redis.
    public string KeyPrefix => _configuration[EventQueueProvider.REDIS_URL_SETTING] is { Length: > 0 } url
        ? LiveRedis.PrefixOf(ConfigurationOptions.Parse(url))
        : DEFAULT_KEY_PREFIX;

    public RedisKey EventsKey => $"{KeyPrefix}:events";

    public RedisKey RetriesKey => $"{KeyPrefix}:retries";

    public async Task<IDatabase> DatabaseAsync()
    {
        Task<ConnectionMultiplexer> connecting;
        lock (_lock)
        {
            _connection ??= ConnectAsync();
            connecting = _connection;
        }

        try
        {
            return (await connecting).GetDatabase();
        }
        catch
        {
            // A connect that failed outright is tried again on the next call.
            lock (_lock)
            {
                if (_connection == connecting)
                {
                    _connection = null;
                }
            }
            throw;
        }
    }

    // Logs the first failure and then at most one more a minute, so a Redis that stays down doesn't fill the log.
    public void ReportDown(string what, Exception ex)
    {
        var now = Clock.GetUtcNow();
        lock (_lock)
        {
            if (_lastWarning is { } last && now - last < WarnEvery)
            {
                return;
            }
            _lastWarning = now;
        }
        Logger.LogWarning(ex, "Redis is not reachable while {What}; trying again", what);
    }

    private Task<ConnectionMultiplexer> ConnectAsync()
    {
        if (_configuration[EventQueueProvider.REDIS_URL_SETTING] is not { Length: > 0 } url || string.IsNullOrWhiteSpace(url))
        {
            throw new InvalidOperationException($"{EventQueueProvider.REDIS_URL_SETTING} is not set.");
        }

        var options = ConfigurationOptions.Parse(url);
        options.AbortOnConnectFail = false;
        options.ConnectTimeout = 2000;
        options.BacklogPolicy = BacklogPolicy.FailFast;
        return ConnectionMultiplexer.ConnectAsync(options);
    }

    public void Dispose()
    {
        Task<ConnectionMultiplexer>? connection;
        lock (_lock)
        {
            connection = _connection;
        }
        if (connection != null)
        {
            _ = connection.ContinueWith(
                static async made => (await made).Dispose(),
                TaskContinuationOptions.OnlyOnRanToCompletion);
        }
    }
}
