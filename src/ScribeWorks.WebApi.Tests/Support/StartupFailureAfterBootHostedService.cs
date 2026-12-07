using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Npgsql;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Tests.Support;

/// <summary>
/// Fails host startup from <see cref="IHostedService.StartAsync"/> after <c>Program</c> has run
/// <c>MigrateScribeWorksDatabaseAsync</c> and any earlier hosted services (for example <c>BuiltInSeeder</c>) have started.
/// </summary>
internal sealed class StartupFailureAfterBootHostedService(IConfiguration configuration) : IHostedService
{
    internal const string FailureMessage =
        "Intentional startup failure after database migration for pool-dispose regression.";

    internal static IReadOnlyList<int> BackendPidsWhenStartupFailed { get; private set; } = [];

    public Task StartAsync(CancellationToken cancellationToken)
    {
        var connectionString = configuration[DatabaseProviders.ConnectionSetting]
            ?? throw new InvalidOperationException("Missing postgres connection for pool-dispose regression.");
        var databaseName = new NpgsqlConnectionStringBuilder(connectionString).Database
            ?? throw new InvalidOperationException("Postgres connection has no database for pool-dispose regression.");
        BackendPidsWhenStartupFailed = TestPostgresConnectionMonitoring.ListBackendPidsForDatabase(databaseName);
        throw new InvalidOperationException(FailureMessage);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}