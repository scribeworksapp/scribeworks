using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Npgsql;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Tests.Support;

internal sealed class StartupFailureAfterBootHostedService(IConfiguration configuration) : IHostedService
{
    internal static IReadOnlyList<int> BackendPidsAfterMigrations { get; private set; } = [];

    public Task StartAsync(CancellationToken cancellationToken)
    {
        var connectionString = configuration[DatabaseProviders.ConnectionSetting]
            ?? throw new InvalidOperationException("Missing postgres connection for pool-dispose regression.");
        var databaseName = new NpgsqlConnectionStringBuilder(connectionString).Database
            ?? throw new InvalidOperationException("Postgres connection has no database for pool-dispose regression.");
        BackendPidsAfterMigrations = TestPostgresConnectionMonitoring.ListBackendPidsForDatabase(databaseName);
        throw new InvalidOperationException("Intentional startup failure after database migration for pool-dispose regression.");
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}