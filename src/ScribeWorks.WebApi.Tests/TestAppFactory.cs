using System.Runtime.ExceptionServices;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Time.Testing;
using Npgsql;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Findings;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Data;
using ShipLean.Backups.Schedule;
using ScribeWorks.WebApi.Tests.Probes;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests;

public static class TestAppFactory
{
    public static WebApplicationFactory<ApiMarker> Create(
        string dbPath,
        string adminEmail,
        FakeTimeProvider clock,
        Dictionary<string, string?>? extraConfig = null,
        Dictionary<string, HttpMessageHandler>? namedHandlers = null,
        Action<IServiceCollection>? configureServices = null,
        bool withRealCleanupEngine = false,
        bool pathBasedPostgresDatabase = true,
        int failTrustedProxyMisconfigurationOnCreateHostAttempts = 0)
        => new ScribeWorksWebApplicationFactory(
            dbPath,
            adminEmail,
            clock,
            extraConfig,
            namedHandlers,
            configureServices,
            withRealCleanupEngine,
            pathBasedPostgresDatabase,
            failTrustedProxyMisconfigurationOnCreateHostAttempts);

    public static string NewDatabasePath() =>
        Path.Combine(Directory.CreateTempSubdirectory("scribe-works-tests-").FullName, "scribe-works.db");

    public static string NewWebRoot(string dbPath)
    {
        var webRoot = dbPath + "-wwwroot";
        Directory.CreateDirectory(webRoot);
        File.WriteAllText(Path.Combine(webRoot, "index.html"), SPA_SHELL);
        return webRoot;
    }

    public const string SPA_SHELL = "<!doctype html><title>ScribeWorks</title><div id=\"root\"></div>";

    public static void DeleteDatabase(string dbPath)
    {
        if (Directory.Exists(dbPath + "-wwwroot"))
        {
            Directory.Delete(dbPath + "-wwwroot", recursive: true);
        }
        if (Directory.Exists(DataProtectionSetup.KeysFolderOf(dbPath)))
        {
            Directory.Delete(DataProtectionSetup.KeysFolderOf(dbPath), recursive: true);
        }
        foreach (var suffix in new[] { "", "-shm", "-wal" })
        {
            File.Delete(dbPath + suffix);
        }
        if (Path.GetDirectoryName(dbPath) is { } folder && Directory.Exists(folder) && Path.GetFileName(folder).StartsWith("scribe-works-tests-"))
        {
            Directory.Delete(folder, recursive: true);
        }
    }

    private sealed class ScribeWorksWebApplicationFactory(
        string dbPath,
        string adminEmail,
        FakeTimeProvider clock,
        Dictionary<string, string?>? extraConfig,
        Dictionary<string, HttpMessageHandler>? namedHandlers,
        Action<IServiceCollection>? configureServices,
        bool withRealCleanupEngine,
        bool pathBasedPostgresDatabase,
        int failTrustedProxyMisconfigurationOnCreateHostAttempts) : WebApplicationFactory<ApiMarker>
    {
        private string? _postgresPoolConnectionString;

        private bool _skipDisposePoolClear;

        private int _remainingFailTrustedProxyMisconfigurationAttempts =
            failTrustedProxyMisconfigurationOnCreateHostAttempts;

        protected override IHost CreateHost(IHostBuilder builder)
        {
            _skipDisposePoolClear = false;
            _postgresPoolConnectionString = null;

            builder.ConfigureServices((context, _) =>
            {
                _postgresPoolConnectionString = ResolvePostgresConnectionString(context.Configuration);
            });

            if (_remainingFailTrustedProxyMisconfigurationAttempts > 0)
            {
                _remainingFailTrustedProxyMisconfigurationAttempts--;
                builder.ConfigureAppConfiguration((_, config) =>
                {
                    config.AddInMemoryCollection(new Dictionary<string, string?>
                    {
                        [TrustedProxiesSetup.CONFIG_KEY] = "proxy.internal",
                    });
                });
            }

            try
            {
                return base.CreateHost(builder);
            }
            catch (Exception ex)
            {
                try
                {
                    if (TryClearPostgresPoolForHost())
                    {
                        _skipDisposePoolClear = true;
                    }
                }
                catch (Exception clearEx)
                {
                    throw new AggregateException(ex, clearEx);
                }

                ExceptionDispatchInfo.Capture(ex).Throw();
                throw;
            }
        }

        private static string? ResolvePostgresConnectionString(IConfiguration configuration)
        {
            foreach (var pair in configuration.AsEnumerable())
            {
                if (string.Equals(pair.Key, DatabaseProviders.ConnectionSetting, StringComparison.OrdinalIgnoreCase)
                    && !string.IsNullOrWhiteSpace(pair.Value))
                {
                    return pair.Value;
                }
            }

            return null;
        }

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.ConfigureAppConfiguration((_, config) =>
            {
                config.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["SCRIBEWORKS_DB_PATH"] = dbPath,
                    ["SCRIBEWORKS_ADMIN_EMAIL"] = adminEmail,
                    // Nothing listens there: no test's tool calls are counted in ShipLean.
                    [FindingsSettings.COLLECTOR_KEY] = "http://127.0.0.1:9/v1/findings",
                });
                foreach (var (key, value) in TestPostgresDatabases.SettingsFor(dbPath, extraConfig, pathBasedPostgresDatabase))
                {
                    config.AddInMemoryCollection(new Dictionary<string, string?> { [key] = value });
                }

                if (extraConfig != null)
                {
                    config.AddInMemoryCollection(extraConfig);
                }

            });
            builder.ConfigureServices(services => services.AddSingleton<TimeProvider>(clock));
            builder.ConfigureServices(services => services.AddTestScheme());
            builder.UseWebRoot(NewWebRoot(dbPath));
            // No test runs a backup it didn't ask for.
            builder.ConfigureServices(services => services.Remove(services.Single(service =>
                service.ServiceType == typeof(IHostedService) && service.ImplementationType == typeof(BackupScheduleService))));
            builder.ConfigureServices(services => services.AddControllers().AddApplicationPart(typeof(PingProbeController).Assembly));
            foreach (var (name, handler) in namedHandlers ?? [])
            {
                builder.ConfigureServices(services => services
                    .AddHttpClient(name)
                    .ConfigurePrimaryHttpMessageHandler(() => handler));
            }

            if (!withRealCleanupEngine)
            {
                builder.ConfigureServices(services =>
                {
                    services.RemoveAll<ICleanupEngine>();
                    services.AddSingleton<ICleanupEngine, Cleanup.PassThroughCleanupEngine>();
                });
            }

            if (configureServices != null)
            {
                builder.ConfigureServices(configureServices);
            }
        }

        public override async ValueTask DisposeAsync()
        {
            try
            {
                await base.DisposeAsync();
            }
            finally
            {
                if (!_skipDisposePoolClear)
                {
                    TryClearPostgresPoolForHost();
                }
            }
        }

        private bool TryClearPostgresPoolForHost()
        {
            if (string.IsNullOrWhiteSpace(_postgresPoolConnectionString)
                || !CanClearPoolForConnectionString(_postgresPoolConnectionString))
            {
                return false;
            }

            TestPostgresConnectionMonitoring.ClearConnectionPool(_postgresPoolConnectionString);
            return true;
        }

        private static bool CanClearPoolForConnectionString(string connectionString)
        {
            try
            {
                _ = new NpgsqlConnectionStringBuilder(connectionString);
                using var connection = new NpgsqlConnection(connectionString);
                return true;
            }
            catch (Exception ex) when (ex is ArgumentException or FormatException)
            {
                return false;
            }
        }
    }
}