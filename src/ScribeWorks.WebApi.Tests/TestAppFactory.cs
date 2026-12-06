using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Data;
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
        bool withRealCleanupEngine = false)
        => new ScribeWorksWebApplicationFactory(
            dbPath,
            adminEmail,
            clock,
            extraConfig,
            namedHandlers,
            configureServices,
            withRealCleanupEngine);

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
        bool withRealCleanupEngine) : WebApplicationFactory<ApiMarker>
    {
        private string? _postgresPoolConnectionString;

        protected override IHost CreateHost(IHostBuilder builder)
        {
            _postgresPoolConnectionString = ResolvePostgresConnectionString(BuildTestConfiguration());
            try
            {
                return base.CreateHost(builder);
            }
            catch
            {
                ClearPostgresPoolForHost();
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

        private IConfiguration BuildTestConfiguration()
        {
            var configBuilder = new ConfigurationBuilder();
            configBuilder.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["SCRIBEWORKS_DB_PATH"] = dbPath,
                ["SCRIBEWORKS_ADMIN_EMAIL"] = adminEmail,
            });
            foreach (var (key, value) in TestPostgresDatabases.SettingsFor(dbPath, extraConfig))
            {
                configBuilder.AddInMemoryCollection(new Dictionary<string, string?> { [key] = value });
            }

            if (extraConfig != null)
            {
                configBuilder.AddInMemoryCollection(extraConfig);
            }

            return configBuilder.Build();
        }

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.ConfigureAppConfiguration((_, config) =>
            {
                config.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["SCRIBEWORKS_DB_PATH"] = dbPath,
                    ["SCRIBEWORKS_ADMIN_EMAIL"] = adminEmail,
                });
                foreach (var (key, value) in TestPostgresDatabases.SettingsFor(dbPath, extraConfig))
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
            ClearPostgresPoolForHost();
            try
            {
                await base.DisposeAsync();
            }
            finally
            {
                ClearPostgresPoolForHost();
            }
        }

        private void ClearPostgresPoolForHost()
        {
            if (string.IsNullOrWhiteSpace(_postgresPoolConnectionString))
            {
                return;
            }

            TestPostgresConnectionMonitoring.ClearConnectionPool(_postgresPoolConnectionString);
        }
    }
}