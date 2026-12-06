using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.AspNetCore.DataProtection.Repositories;
using Microsoft.Extensions.Options;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Infrastructure.Identity;

// Session-cookie keys live beside the SQLite file on disk, or in the Postgres database when SCRIBEWORKS_DB_CONNECTION is set,
// so a container restart or a second host on the shared database still opens every cookie.
public static class DataProtectionSetup
{
    public const string DB_PATH_SETTING = "SCRIBEWORKS_DB_PATH";

    public const string DEFAULT_DB_PATH = "/data/scribe-works.db";

    private const string APPLICATION_NAME = "scribe-works";

    public static string KeysFolderOf(string dbPath) => $"{dbPath}-keys";

    public static IServiceCollection AddScribeWorksDataProtection(this IServiceCollection services)
    {
        services.AddDataProtection()
            .SetApplicationName(APPLICATION_NAME);
        services.AddOptions<KeyManagementOptions>().Configure<IConfiguration, IServiceProvider, ILoggerFactory>((options, configuration, provider, loggers) =>
        {
            if (DatabaseProviders.UsesPostgres(configuration))
            {
                options.XmlRepository = new EntityFrameworkCoreXmlRepository<PostgresAppDbContext>(provider, loggers);
            }
            else
            {
                var dbPath = configuration[DB_PATH_SETTING] ?? DEFAULT_DB_PATH;
                var folder = Directory.CreateDirectory(KeysFolderOf(dbPath));
                options.XmlRepository = new FileSystemXmlRepository(folder, loggers);
            }
        });
        return services;
    }
}