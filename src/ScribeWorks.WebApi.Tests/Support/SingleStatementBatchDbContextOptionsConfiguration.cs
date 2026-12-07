using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Tests.Support;

internal sealed class SingleStatementBatchDbContextOptionsConfiguration : IDbContextOptionsConfiguration<AppDbContext>
{
    public void Configure(IServiceProvider serviceProvider, DbContextOptionsBuilder optionsBuilder)
    {
        var configuration = serviceProvider.GetRequiredService<IConfiguration>();
        if (!DatabaseProviders.UsesPostgres(configuration))
        {
            return;
        }

        var raw = configuration[DatabaseProviders.ConnectionSetting]!;
        DatabaseSetup.EnsurePostgresConnectionSupported(raw);
        optionsBuilder.UseNpgsql(
            raw,
            npgsql => npgsql
                .MigrationsAssembly(typeof(PostgresAppDbContext).Assembly.GetName().Name)
                .MaxBatchSize(1));
    }
}