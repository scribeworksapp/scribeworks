using Microsoft.EntityFrameworkCore;
using Npgsql;
using ScribeWorks.WebApi.Features.Agents.Search;
using ScribeWorks.WebApi.Features.SummaryTemplates;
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
            if (DatabaseProviders.UsesPostgres(configuration))
            {
                return;
            }

            var dbPath = configuration[DataProtectionSetup.DB_PATH_SETTING] ?? DataProtectionSetup.DEFAULT_DB_PATH;
            options.UseSqlite($"Data Source={dbPath}");
        });
        services.AddDbContext<PostgresAppDbContext>((provider, options) =>
        {
            var configuration = provider.GetRequiredService<IConfiguration>();
            var raw = configuration[DatabaseProviders.ConnectionSetting]!;
            EnsurePostgresConnectionSupported(raw);
            options.UseNpgsql(
                raw,
                npgsql => npgsql.MigrationsAssembly(typeof(PostgresAppDbContext).Assembly.GetName().Name));
            AppDbContextOptionsApplier.ApplyAppDbContextConfigurations(provider, options);
        });
        services.AddScoped<AppDbContext>(provider => DatabaseProviders.UsesPostgres(provider.GetRequiredService<IConfiguration>())
            ? provider.GetRequiredService<PostgresAppDbContext>()
            : new AppDbContext(provider.GetRequiredService<DbContextOptions<AppDbContext>>()));
        services.AddTranscriptSearch();
        return services;
    }

    public static void EnsurePostgresConnectionSupported(string connectionString)
    {
        var builder = new NpgsqlConnectionStringBuilder(connectionString);
        if (builder.Multiplexing)
        {
            throw new InvalidOperationException(
                "SCRIBEWORKS_DB_CONNECTION: Multiplexing=true is not supported. Startup migrations and advisory locks require a stable physical session per open connection; disable multiplexing on this connection string.");
        }
    }

    public static string FormatPostgresConnectionForLog(string connectionString)
    {
        var source = new NpgsqlConnectionStringBuilder(connectionString);
        var safe = new NpgsqlConnectionStringBuilder
        {
            Host = source.Host,
            Port = source.Port,
            Database = source.Database,
            Username = source.Username,
            SearchPath = source.SearchPath,
        };
        return safe.ConnectionString;
    }

    public static async Task MigrateScribeWorksDatabaseAsync(this WebApplication app)
    {
        using var scope = app.Services.CreateScope();
        var configuration = scope.ServiceProvider.GetRequiredService<IConfiguration>();
        if (DatabaseProviders.UsesPostgres(configuration))
        {
            var raw = configuration[DatabaseProviders.ConnectionSetting]!;
            EnsurePostgresConnectionSupported(raw);
            app.Logger.LogInformation(
                "Database provider Postgres ({Connection})",
                FormatPostgresConnectionForLog(raw));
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
                if (BuiltInTemplateSeedingStartup.OnBeforeMigrationAdvisoryLockAsync != null)
                {
                    await BuiltInTemplateSeedingStartup.OnBeforeMigrationAdvisoryLockAsync(default);
                }

                await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_lock({0})", PostgresMigrationLockKey);
                try
                {
                    await db.Database.MigrateAsync();
                    if (BuiltInTemplateSeedingStartup.SeedUnderMigrationAdvisoryLock)
                    {
                        await BuiltInTemplateSeeding.EnsureAsync(
                            db,
                            scope.ServiceProvider.GetRequiredService<TimeProvider>(),
                            scope.ServiceProvider.GetRequiredService<ILogger<BuiltInSeeder>>(),
                            default);
                    }
                }
                finally
                {
                    await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_unlock({0})", PostgresMigrationLockKey);
                }

                if (!BuiltInTemplateSeedingStartup.SeedUnderMigrationAdvisoryLock)
                {
                    await BuiltInTemplateSeeding.EnsureAsync(
                        db,
                        scope.ServiceProvider.GetRequiredService<TimeProvider>(),
                        scope.ServiceProvider.GetRequiredService<ILogger<BuiltInSeeder>>(),
                        default);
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