using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.AspNetCore.DataProtection.Repositories;
using Microsoft.Extensions.Options;

namespace ScribeWorks.WebApi.Infrastructure.Identity;

// The keys that seal the session cookie are kept in a folder next to the SQLite file (on the same volume), so a restart or
// a second host on that volume still opens every cookie. Without this the container's keys die with it and everyone is
// signed out on each deploy.
public static class DataProtectionSetup
{
    public const string DB_PATH_SETTING = "SCRIBEWORKS_DB_PATH";

    public const string DEFAULT_DB_PATH = "/data/scribe-works.db";

    private const string APPLICATION_NAME = "scribe-works";

    public static string KeysFolderOf(string dbPath) => $"{dbPath}-keys";

    public static IServiceCollection AddScribeWorksDataProtection(this IServiceCollection services)
    {
        services.AddDataProtection().SetApplicationName(APPLICATION_NAME);
        // Resolved when the key ring is first used, not at build time, so a test host's config override is honoured.
        services.AddOptions<KeyManagementOptions>().Configure<IConfiguration, ILoggerFactory>((options, configuration, loggers) =>
        {
            var folder = Directory.CreateDirectory(KeysFolderOf(configuration[DB_PATH_SETTING] ?? DEFAULT_DB_PATH));
            options.XmlRepository = new FileSystemXmlRepository(folder, loggers);
        });
        return services;
    }
}
