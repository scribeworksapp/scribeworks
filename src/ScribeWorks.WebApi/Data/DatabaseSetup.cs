using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Data;

public static class DatabaseSetup
{
    // Postgres, chosen by SCRIBEWORKS_DB_CONNECTION, comes next.
    public static IServiceCollection AddScribeWorksDatabase(this IServiceCollection services)
    {
        services.AddDbContext<AppDbContext>((provider, options) =>
        {
            var dbPath = provider.GetRequiredService<IConfiguration>()[DataProtectionSetup.DB_PATH_SETTING] ?? DataProtectionSetup.DEFAULT_DB_PATH;
            options.UseSqlite($"Data Source={dbPath}");
        });
        return services;
    }

    // Single-instance app: apply migrations on startup, no orchestration needed.
    public static async Task MigrateScribeWorksDatabaseAsync(this WebApplication app)
    {
        using var scope = app.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
    }
}