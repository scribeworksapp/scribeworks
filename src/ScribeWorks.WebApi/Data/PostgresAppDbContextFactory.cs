using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace ScribeWorks.WebApi.Data;

public sealed class PostgresAppDbContextFactory : IDesignTimeDbContextFactory<PostgresAppDbContext>
{
    public const string DesignTimeConnectionSetting = "SCRIBEWORKS_TEST_POSTGRES";

    public PostgresAppDbContext CreateDbContext(string[] args)
    {
        var connectionString = Environment.GetEnvironmentVariable(DesignTimeConnectionSetting);
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            throw new InvalidOperationException($"{DesignTimeConnectionSetting} must be set to add Postgres migrations.");
        }

        var options = new DbContextOptionsBuilder<PostgresAppDbContext>()
            .UseNpgsql(
                connectionString,
                npgsql => npgsql.MigrationsAssembly(typeof(PostgresAppDbContext).Assembly.GetName().Name))
            .Options;
        return new PostgresAppDbContext(options);
    }
}