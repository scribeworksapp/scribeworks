using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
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
    // In-memory config is added after appsettings.*.json, so these values win
    // over the Development defaults.
    //
    // namedHandlers stubs an outbound HttpClient by its named-client name: the code
    // under test is the production one, only the socket is different, so there is
    // never a test branch in production code. extraConfig carries any further
    // SCRIBEWORKS_* values a fixture needs. configureServices runs after Program.cs has
    // registered everything, for a fixture that has to swap one more service the
    // same way. Serilog owns the logger factory and ignores other providers, so a
    // logger is replaced per category rather than added as a provider.
    public static WebApplicationFactory<ApiMarker> Create(
        string dbPath,
        string adminEmail,
        FakeTimeProvider clock,
        Dictionary<string, string?>? extraConfig = null,
        Dictionary<string, HttpMessageHandler>? namedHandlers = null,
        Action<IServiceCollection>? configureServices = null,
        bool withRealCleanupEngine = false)
        => new WebApplicationFactory<ApiMarker>().WithWebHostBuilder(builder =>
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
            // The SPA is built into wwwroot, which CI's backend job doesn't have, so the host serves a stand-in shell.
            builder.UseWebRoot(NewWebRoot(dbPath));
            // The probe controllers live in this assembly, which the app does not reference.
            builder.ConfigureServices(services => services.AddControllers().AddApplicationPart(typeof(PingProbeController).Assembly));
            foreach (var (name, handler) in namedHandlers ?? [])
            {
                builder.ConfigureServices(services => services
                    .AddHttpClient(name)
                    .ConfigurePrimaryHttpMessageHandler(() => handler));
            }
            // Every host runs the pass-through engine unless a fixture opts in, so scripted-model tests never see clean-up calls.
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
        });

    public static string NewDatabasePath() =>
        // Each database gets its own folder, so files kept beside it (such as pending-events.jsonl) never reach another test.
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
}
