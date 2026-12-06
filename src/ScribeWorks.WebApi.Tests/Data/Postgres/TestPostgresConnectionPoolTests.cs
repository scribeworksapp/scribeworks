using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Time.Testing;
using Npgsql;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Data.Postgres;

[RequiresTestPostgres]
[TestFixture]
public sealed class TestPostgresConnectionPoolTests
{
    private const int HostCount = 20;

    private const int AsyncHostCount = 5;

    private static readonly TimeSpan BackendExitTimeout = TimeSpan.FromSeconds(10);

    private static async Task AssertBackendsClosedAfterDisposeAsync(
        string databaseName,
        IReadOnlyList<int> backendPids,
        string? poolConnectionString = null)
    {
        await TestPostgresConnectionMonitoring.AssertDatabaseBackendsClosedAsync(
            databaseName,
            backendPids,
            BackendExitTimeout,
            poolConnectionString);
    }

    private static void WithoutHostedServices(IServiceCollection services)
    {
        foreach (var hosted in services.Where(d => d.ServiceType == typeof(IHostedService)).ToList())
        {
            services.Remove(hosted);
        }
    }

    private static Action<IServiceCollection> PoolTestServices(Action<IServiceCollection>? configure = null)
        => services =>
        {
            WithoutHostedServices(services);
            configure?.Invoke(services);
        };

    [Test]
    public async Task TestAppFactory_WhenManyHostsDisposed_ShouldNotLeaveIdleConnectionsToThoseDatabases()
    {
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 9, 12, 0, 0, TimeSpan.Zero));
        for (var i = 0; i < HostCount; i++)
        {
            var connection = TestPostgresDatabases.CreateEmpty();
            var databaseName = new NpgsqlConnectionStringBuilder(connection).Database!;
            IReadOnlyList<int> backendPids;
            await using (var host = TestAppFactory.Create(
                             TestAppFactory.NewDatabasePath(),
                             "admin@example.test",
                             clock,
                             extraConfig: new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection },
                             configureServices: PoolTestServices()))
            {
                _ = host.Services;
                backendPids = TestPostgresConnectionMonitoring.ListBackendPidsForDatabase(databaseName);
            }

            await AssertBackendsClosedAfterDisposeAsync(databaseName, backendPids, connection);
        }

        HostCount.ShouldBe(20);
    }

    [Test]
    public async Task TestAppFactory_WhenManyHostsDisposedAsynchronously_ShouldNotLeaveIdleConnectionsToThoseDatabases()
    {
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 10, 12, 0, 0, TimeSpan.Zero));
        for (var i = 0; i < AsyncHostCount; i++)
        {
            var connection = TestPostgresDatabases.CreateEmpty();
            var databaseName = new NpgsqlConnectionStringBuilder(connection).Database!;
            IReadOnlyList<int> backendPids;
            await using (var host = TestAppFactory.Create(
                             TestAppFactory.NewDatabasePath(),
                             "admin@example.test",
                             clock,
                             extraConfig: new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection },
                             configureServices: PoolTestServices()))
            {
                _ = host.Services;
                backendPids = TestPostgresConnectionMonitoring.ListBackendPidsForDatabase(databaseName);
            }

            await AssertBackendsClosedAfterDisposeAsync(databaseName, backendPids, connection);
        }

        AsyncHostCount.ShouldBe(5);
    }

    [Test]
    public async Task TestAppFactory_WhenLowercaseConnectionKeyDisposedAsynchronously_ShouldNotLeaveIdleConnections()
    {
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 11, 12, 0, 0, TimeSpan.Zero));
        var connection = TestPostgresDatabases.CreateEmpty();
        var databaseName = new NpgsqlConnectionStringBuilder(connection).Database!;
        IReadOnlyList<int> backendPids;
        await using (var host = TestAppFactory.Create(
                         TestAppFactory.NewDatabasePath(),
                         "admin@example.test",
                         clock,
                         extraConfig: new Dictionary<string, string?> { ["scribeworks_db_connection"] = connection },
                         configureServices: PoolTestServices()))
        {
            _ = host.Services;
            backendPids = TestPostgresConnectionMonitoring.ListBackendPidsForDatabase(databaseName);
        }

        await AssertBackendsClosedAfterDisposeAsync(databaseName, backendPids, connection);
        databaseName.ShouldStartWith("sw_test_");
    }

    [Test]
    public async Task TestAppFactory_WhenNeverStarted_ShouldNotCreateTheDatabaseOrLeaveConnections()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        var databaseName = TestPostgresDatabases.DatabaseNameFor(dbPath);
        IReadOnlyList<int> backendPids;
        await using (var neverStartedHost = TestAppFactory.Create(dbPath, "admin@example.test", new FakeTimeProvider()))
        {
            neverStartedHost.ShouldNotBeNull();
            backendPids = TestPostgresConnectionMonitoring.ListBackendPidsForDatabase(databaseName);
        }

        TestPostgresDatabases.DatabaseExists(databaseName).ShouldBeFalse();
        await AssertBackendsClosedAfterDisposeAsync(databaseName, backendPids);
    }

    [Test]
    public async Task TestAppFactory_WhenStartupFailsAfterMigrations_ShouldClearPoolAndCloseBackends()
    {
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 13, 12, 0, 0, TimeSpan.Zero));
        var connection = TestPostgresDatabases.CreateEmpty();
        var databaseName = new NpgsqlConnectionStringBuilder(connection).Database!;
        var factory = TestAppFactory.Create(
            TestAppFactory.NewDatabasePath(),
            "admin@example.test",
            clock,
            extraConfig: new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection },
            configureServices: PoolTestServices(services => services.AddSingleton<IHostedService, StartupFailureAfterBootHostedService>()));
        IReadOnlyList<int> backendPids = Array.Empty<int>();
        try
        {
            var startup = Task.Run(() => _ = factory.Services);
            var failure = await Should.ThrowAsync<Exception>(async () => await startup);
            failure.GetBaseException().Message.ShouldContain("Intentional startup failure");
            backendPids = StartupFailureAfterBootHostedService.BackendPidsAfterMigrations;
            backendPids.Count.ShouldBeGreaterThan(0);
        }
        finally
        {
            await factory.DisposeAsync();
        }

        await AssertBackendsClosedAfterDisposeAsync(databaseName, backendPids, connection);
    }
}