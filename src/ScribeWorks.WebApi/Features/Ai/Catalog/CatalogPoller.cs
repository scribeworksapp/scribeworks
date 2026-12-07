using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Features.Ai.Catalog;

// Keeps the model lists fresh (D18): local and custom servers every 10 minutes, OpenRouter once a day. A provider the poller has
// not seen yet is refreshed on the next tick. A failed round is logged and the next tick tries again, so the host never stops.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed partial class CatalogPoller(IServiceScopeFactory scopes, IProviderStore providers, TimeProvider clock, ILogger<CatalogPoller> logger) : BackgroundService
{
    public static readonly TimeSpan LOCAL_PERIOD = TimeSpan.FromMinutes(10);

    public static readonly TimeSpan OPENROUTER_PERIOD = TimeSpan.FromDays(1);

    private readonly Dictionary<Guid, DateTimeOffset> _refreshedAt = [];

    // A one-shot wait per round, not a PeriodicTimer: a FakeTimeProvider calls a periodic timer back once for every period a test
    // skips, so a test that moves the clock 90 days would run 13,000 rounds. The next wait starts before the round, so a clock that
    // moves while a round runs is never missed.
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            var next = Task.Delay(LOCAL_PERIOD, clock, stoppingToken);
            try
            {
                await RefreshDueAsync(stoppingToken);
            }
            catch (Exception e) when (!stoppingToken.IsCancellationRequested)
            {
                LogRoundFailed(e);
            }

            try
            {
                await next;
            }
            catch (OperationCanceledException)
            {
                return;
            }
        }
    }

    private async Task RefreshDueAsync(CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow();
        foreach (var provider in await providers.ListAsync(cancellationToken))
        {
            var period = provider.Kind == ProviderKind.OpenRouter ? OPENROUTER_PERIOD : LOCAL_PERIOD;
            if (provider.LockedByEnvironment || (_refreshedAt.TryGetValue(provider.Id, out var last) && now - last < period - TimeSpan.FromSeconds(1)))
            {
                continue;
            }

            _refreshedAt[provider.Id] = now;
            await using var scope = scopes.CreateAsyncScope();
            try
            {
                await scope.ServiceProvider.GetRequiredService<IModelCatalog>().RefreshAsync(provider.Id, cancellationToken);
            }
            catch (Exception e) when (!cancellationToken.IsCancellationRequested)
            {
                LogProviderFailed(e, provider.Id);
            }
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "The model list refresh failed; trying again next time")]
    private partial void LogRoundFailed(Exception exception);

    [LoggerMessage(Level = LogLevel.Warning, Message = "The model list refresh of provider {ProviderId} failed; trying again next time")]
    private partial void LogProviderFailed(Exception exception, Guid providerId);
}
