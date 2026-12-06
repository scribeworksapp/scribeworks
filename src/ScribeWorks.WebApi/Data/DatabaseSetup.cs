using Microsoft.EntityFrameworkCore;
using Npgsql;
using ScribeWorks.WebApi.Features.Agents.Search;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Data;

public static class DatabaseSetup
{
    // The bytes of "SCRIBEWS" as a long; arbitrary but shared by every instance.
    public const long PostgresMigrationLockKey = 0x5363726962655773;

    public static IServiceCollection AddScribeWorksDatabase(this IServiceCollection services)
    {
        services.AddDbContext<AppDbContext>((provider, options) =>
        {
            var configuration = provider.GetRequiredService<IConfiguration>();
            var dbPath = configuration[DataProtectionSetup.DB_PATH_SETTING] ?? DataProtectionSetup.DEFAULT_DB_PATH;
            options.UseSqlite($"Data Source={dbPath}");
        });
        services.AddDbContext<PostgresAppDbContext>((provider, options) =>
        {
            var configuration = provider.GetRequiredService<IConfiguration>();
            options.UseNpgsql(
                configuration[DatabaseProviders.ConnectionSetting],
                npgsql => npgsql.MigrationsAssembly(typeof(PostgresAppDbContext).Assembly.GetName().Name)
                    .MigrationsHistoryTable("__EFMigrationsHistory", "public"));
        });
        services.AddScoped<AppDbContext>(provider => DatabaseProviders.UsesPostgres(provider.GetRequiredService<IConfiguration>())
            ? provider.GetRequiredService<PostgresAppDbContext>()
            : new AppDbContext(provider.GetRequiredService<DbContextOptions<AppDbContext>>()));
        services.AddTranscriptSearch();
        return services;
    }

    public static async Task MigrateScribeWorksDatabaseAsync(this WebApplication app)
    {
        using var scope = app.Services.CreateScope();
        var configuration = scope.ServiceProvider.GetRequiredService<IConfiguration>();
        if (DatabaseProviders.UsesPostgres(configuration))
        {
            var raw = configuration[DatabaseProviders.ConnectionSetting]!;
            var logged = new NpgsqlConnectionStringBuilder(raw) { Password = null };
            app.Logger.LogInformation("Database provider Postgres ({Connection})", logged.ConnectionString);
        }
        else
        {
            var dbPath = configuration[DataProtectionSetup.DB_PATH_SETTING] ?? DataProtectionSetup.DEFAULT_DB_PATH;
            app.Logger.LogInformation("Database provider SQLite (Data Source={DbPath})", dbPath);
        }

        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        if (db.Database.IsNpgsql())
        {
            await db.Database.OpenConnectionAsync();
            try
            {
                await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_lock({0})", PostgresMigrationLockKey);
                try
                {
                    await db.Database.MigrateAsync();
                }
                finally
                {
                    await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_unlock({0})", PostgresMigrationLockKey);
                }
            }
            finally
            {
                await db.Database.CloseConnectionAsync();
            }

            return;
        }

        await db.Database.MigrateAsync();
    }
}