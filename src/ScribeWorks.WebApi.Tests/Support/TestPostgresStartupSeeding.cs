using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.SummaryTemplates;

namespace ScribeWorks.WebApi.Tests.Support;

public static class TestPostgresStartupSeeding
{
    public static async Task MigrateOnlyAsync(IServiceProvider services, CancellationToken cancellationToken = default)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.OpenConnectionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_lock({0})", [DatabaseSetup.PostgresMigrationLockKey], cancellationToken: cancellationToken);
            try
            {
                await db.Database.MigrateAsync(cancellationToken);
            }
            finally
            {
                await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_unlock({0})", [DatabaseSetup.PostgresMigrationLockKey], cancellationToken: cancellationToken);
            }
        }
        finally
        {
            await db.Database.CloseConnectionAsync();
        }
    }

    public static async Task SeedOutsideMigrationAdvisoryLockAsync(
        IServiceProvider services,
        CancellationToken cancellationToken = default)
    {
        using var scope = services.CreateScope();
        var provider = scope.ServiceProvider;
        var db = provider.GetRequiredService<AppDbContext>();
        await BuiltInTemplateSeeding.EnsureAsync(
            db,
            provider.GetRequiredService<TimeProvider>(),
            provider.GetRequiredService<ILogger<BuiltInSeeder>>(),
            cancellationToken);
    }

    public static async Task ClearBuiltInTemplatesAsync(IServiceProvider services, CancellationToken cancellationToken = default)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.ExecuteSqlRawAsync("DELETE FROM \"SummaryTemplateSections\"", cancellationToken);
        await db.Database.ExecuteSqlRawAsync("DELETE FROM \"SummaryTemplates\"", cancellationToken);
    }
}