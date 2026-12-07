using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Time.Testing;
using Npgsql;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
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
        IReadOnlyList<int> backendPids)
    {
        await TestPostgresConnectionMonitoring.AssertDatabaseBackendsClosedAsync(
            databaseName,
            backendPids,
            BackendExitTimeout);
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

    private static void RegisterStartupFailureAfterMigrationAndSeed(IServiceCollection services)
    {
        foreach (var descriptor in services.Where(d => d.ServiceType == typeof(IHostedService)).ToList())
        {
            if (descriptor.ImplementationType is { } implementationType
                && typeof(BackgroundService).IsAssignableFrom(implementationType))
            {
                services.Remove(descriptor);
            }
        }

        services.AddSingleton<IHostedService, StartupFailureAfterBootHostedService>();
    }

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

            await AssertBackendsClosedAfterDisposeAsync(databaseName, backendPids);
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

            await AssertBackendsClosedAfterDisposeAsync(databaseName, backendPids);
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

        await AssertBackendsClosedAfterDisposeAsync(databaseName, backendPids);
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
            configureServices: RegisterStartupFailureAfterMigrationAndSeed);
        IReadOnlyList<int> backendPids;
        try
        {
            var failure = await Should.ThrowAsync<Exception>(async () =>
            {
                await Task.Run(() => _ = factory.CreateClient());
            });
            failure.GetBaseException().Message.ShouldContain(StartupFailureAfterBootHostedService.FailureMessage);
            backendPids = StartupFailureAfterBootHostedService.BackendPidsWhenStartupFailed;
            backendPids.Count.ShouldBeGreaterThan(0);
            await TestPostgresConnectionMonitoring.AssertDatabaseBackendsClosedAsync(
                databaseName,
                backendPids,
                BackendExitTimeout);
        }
        finally
        {
            await factory.DisposeAsync();
        }

        await AssertBackendsClosedAfterDisposeAsync(databaseName, backendPids);
    }

    [Test]
    public async Task TestAppFactory_WhenConnectionComesFromEnvironmentVariable_ShouldNotLeaveBackendsAfterDispose()
    {
        var connection = TestPostgresDatabases.CreateEmpty();
        var databaseName = new NpgsqlConnectionStringBuilder(connection).Database!;
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 14, 12, 0, 0, TimeSpan.Zero));
        var previousConnection = Environment.GetEnvironmentVariable(DatabaseProviders.ConnectionSetting);
        Environment.SetEnvironmentVariable(DatabaseProviders.ConnectionSetting, connection);
        try
        {
            IReadOnlyList<int> backendPids;
            await using (var host = TestAppFactory.Create(
                             TestAppFactory.NewDatabasePath(),
                             "admin@example.test",
                             clock,
                             pathBasedPostgresDatabase: false,
                             configureServices: PoolTestServices()))
            {
                _ = host.CreateClient();
                backendPids = TestPostgresConnectionMonitoring.ListBackendPidsForDatabase(databaseName);
            }

            backendPids.Count.ShouldBeGreaterThan(0);
            await AssertBackendsClosedAfterDisposeAsync(databaseName, backendPids);
        }
        finally
        {
            Environment.SetEnvironmentVariable(DatabaseProviders.ConnectionSetting, previousConnection);
        }
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task TestAppFactory_WhenStartupFailsForTrustedProxyMisconfiguration_ShouldPreserveOriginalError(bool useBadDatabasePassword)
    {
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero));
        var dbPath = TestAppFactory.NewDatabasePath();
        var connection = TestPostgresDatabases.CreateEmpty();
        if (useBadDatabasePassword)
        {
            var builder = new NpgsqlConnectionStringBuilder(connection) { Password = "not-the-real-password" };
            connection = builder.ConnectionString;
        }

        var factory = TestAppFactory.Create(
            dbPath,
            "admin@example.test",
            clock,
            extraConfig: new Dictionary<string, string?>
            {
                [TrustedProxiesSetup.CONFIG_KEY] = "proxy.internal",
                [DatabaseProviders.ConnectionSetting] = connection,
            });
        try
        {
            var failure = await Should.ThrowAsync<Exception>(async () =>
            {
                await Task.Run(() => _ = factory.CreateClient());
            });
            failure.GetBaseException().Message.ShouldContain($"{TrustedProxiesSetup.CONFIG_KEY} has '");
            failure.GetBaseException().ShouldNotBeOfType<NpgsqlException>();
        }
        finally
        {
            await factory.DisposeAsync();
            TestAppFactory.DeleteDatabase(dbPath);
        }

        File.Exists(dbPath).ShouldBeFalse("trusted-proxy startup failure should happen before the SQLite file is created");
    }

    [Test]
    [PostgresOnly("In SQLite mode the test app uses its SQLite file, so there is no path-based Postgres database to see.")]
    public async Task TestAppFactory_WhenEnvironmentConnectionIsSet_ShouldStillUsePathBasedDatabaseInPostgresMode()
    {
        var strayConnection = TestPostgresDatabases.CreateEmpty();
        var strayDatabaseName = new NpgsqlConnectionStringBuilder(strayConnection).Database!;
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 17, 12, 0, 0, TimeSpan.Zero));
        var dbPath = TestAppFactory.NewDatabasePath();
        var pathDatabaseName = TestPostgresDatabases.DatabaseNameFor(dbPath);
        var previousConnection = Environment.GetEnvironmentVariable(DatabaseProviders.ConnectionSetting);
        Environment.SetEnvironmentVariable(DatabaseProviders.ConnectionSetting, strayConnection);
        try
        {
            await using var host = TestAppFactory.Create(
                dbPath,
                "admin@example.test",
                clock,
                configureServices: PoolTestServices());
            _ = host.CreateClient();
            TestPostgresConnectionMonitoring.ListBackendPidsForDatabase(pathDatabaseName).Count.ShouldBeGreaterThan(0);
            TestPostgresConnectionMonitoring.ListBackendPidsForDatabase(strayDatabaseName).Count.ShouldBe(0);
        }
        finally
        {
            Environment.SetEnvironmentVariable(DatabaseProviders.ConnectionSetting, previousConnection);
        }
    }

    [Test]
    public async Task TestAppFactory_WhenStartupFailsThenSucceedsOnSameFactory_ShouldCloseAllBackendsOnDispose()
    {
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 19, 12, 0, 0, TimeSpan.Zero));
        var connection = TestPostgresDatabases.CreateEmpty();
        var databaseName = new NpgsqlConnectionStringBuilder(connection).Database!;
        var dbPath = TestAppFactory.NewDatabasePath();
        await using var factory = TestAppFactory.Create(
            dbPath,
            "admin@example.test",
            clock,
            extraConfig: new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection },
            configureServices: PoolTestServices(),
            failTrustedProxyMisconfigurationOnCreateHostAttempts: 1);
        await Should.ThrowAsync<Exception>(async () =>
        {
            await Task.Run(() => _ = factory.CreateClient());
        });

        _ = factory.CreateClient();
        var backendPids = TestPostgresConnectionMonitoring.ListBackendPidsForDatabase(databaseName);
        backendPids.Count.ShouldBeGreaterThan(0);
        await factory.DisposeAsync();
        await AssertBackendsClosedAfterDisposeAsync(databaseName, backendPids);
    }

    [Test]
    public async Task TestAppFactory_WhenFailedStartupPoolClearThrows_ShouldRetryClearOnDispose()
    {
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 19, 12, 30, 0, TimeSpan.Zero));
        var connection = TestPostgresDatabases.CreateEmpty();
        var databaseName = new NpgsqlConnectionStringBuilder(connection).Database!;
        var factory = TestAppFactory.Create(
            TestAppFactory.NewDatabasePath(),
            "admin@example.test",
            clock,
            extraConfig: new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection },
            configureServices: RegisterStartupFailureAfterMigrationAndSeed);
        TestPostgresConnectionMonitoring.InjectClearPoolFailure = new InvalidOperationException("injected test clear-pool failure");
        IReadOnlyList<int> backendPids;
        try
        {
            var failure = await Should.ThrowAsync<AggregateException>(async () =>
            {
                await Task.Run(() => _ = factory.CreateClient());
            });
            failure.InnerExceptions.Count.ShouldBe(2);
            failure.GetBaseException().Message.ShouldContain(StartupFailureAfterBootHostedService.FailureMessage);
            backendPids = StartupFailureAfterBootHostedService.BackendPidsWhenStartupFailed;
            backendPids.Count.ShouldBeGreaterThan(0);
        }
        finally
        {
            TestPostgresConnectionMonitoring.InjectClearPoolFailure = null;
        }

        try
        {
            await factory.DisposeAsync();
        }
        finally
        {
            await AssertBackendsClosedAfterDisposeAsync(databaseName, backendPids);
        }
    }

    [Test]
    public async Task TestAppFactory_WhenStartupFailsWithMalformedConnectionAndBadProxy_ShouldNotMaskProxyErrorOnAwaitUsingDispose()
    {
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 18, 12, 0, 0, TimeSpan.Zero));
        var failure = await Should.ThrowAsync<Exception>(async () =>
        {
            await using var host = TestAppFactory.Create(
                TestAppFactory.NewDatabasePath(),
                "admin@example.test",
                clock,
                extraConfig: new Dictionary<string, string?>
                {
                    [TrustedProxiesSetup.CONFIG_KEY] = "proxy.internal",
                    [DatabaseProviders.ConnectionSetting] = "not-a-valid-connection-string",
                });
            _ = host.CreateClient();
        });
        failure.GetBaseException().Message.ShouldContain($"{TrustedProxiesSetup.CONFIG_KEY} has '");
        failure.GetBaseException().ShouldNotBeOfType<ArgumentException>();
        failure.ShouldNotBeOfType<AggregateException>();
    }

    [Test]
    public async Task TestAppFactory_WhenStartupFailsWithParseableConnectionMissingHost_ShouldPreserveProxyError()
    {
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 18, 12, 30, 0, TimeSpan.Zero));
        var failure = await Should.ThrowAsync<Exception>(async () =>
        {
            await using var host = TestAppFactory.Create(
                TestAppFactory.NewDatabasePath(),
                "admin@example.test",
                clock,
                extraConfig: new Dictionary<string, string?>
                {
                    [TrustedProxiesSetup.CONFIG_KEY] = "proxy.internal",
                    [DatabaseProviders.ConnectionSetting] = "Username=test",
                });
            _ = host.CreateClient();
        });
        failure.GetBaseException().Message.ShouldContain($"{TrustedProxiesSetup.CONFIG_KEY} has '");
        failure.GetBaseException().ShouldNotBeOfType<ArgumentException>();
        failure.ShouldNotBeOfType<AggregateException>();
    }

    [Test]
    public async Task TestAppFactory_WhenFailedAttemptUsedAnotherDatabase_ShouldClearTheSuccessfulDatabaseOnDispose()
    {
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 19, 13, 0, 0, TimeSpan.Zero));
        var connectionA = TestPostgresDatabases.CreateEmpty();
        var connectionB = TestPostgresDatabases.CreateEmpty();
        var databaseB = new NpgsqlConnectionStringBuilder(connectionB).Database!;
        var previousConnection = Environment.GetEnvironmentVariable(DatabaseProviders.ConnectionSetting);
        Environment.SetEnvironmentVariable(DatabaseProviders.ConnectionSetting, connectionA);
        var factory = TestAppFactory.Create(
            TestAppFactory.NewDatabasePath(),
            "admin@example.test",
            clock,
            pathBasedPostgresDatabase: false,
            configureServices: PoolTestServices(),
            failTrustedProxyMisconfigurationOnCreateHostAttempts: 1);
        IReadOnlyList<int> backendPids;
        try
        {
            await Should.ThrowAsync<Exception>(async () =>
            {
                await Task.Run(() => _ = factory.CreateClient());
            });
            Environment.SetEnvironmentVariable(DatabaseProviders.ConnectionSetting, connectionB);
            _ = factory.CreateClient();
            backendPids = TestPostgresConnectionMonitoring.ListBackendPidsForDatabase(databaseB);
            backendPids.Count.ShouldBeGreaterThan(0);
        }
        finally
        {
            await factory.DisposeAsync();
            Environment.SetEnvironmentVariable(DatabaseProviders.ConnectionSetting, previousConnection);
        }

        await AssertBackendsClosedAfterDisposeAsync(databaseB, backendPids);
    }

    [Test]
    public async Task TestAppFactory_WhenExtraConfigConnectionIsSet_ShouldWinOverEnvironmentVariable()
    {
        var envConnection = TestPostgresDatabases.CreateEmpty();
        var extraConnection = TestPostgresDatabases.CreateEmpty();
        var extraDatabaseName = new NpgsqlConnectionStringBuilder(extraConnection).Database!;
        var envDatabaseName = new NpgsqlConnectionStringBuilder(envConnection).Database!;
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 16, 12, 0, 0, TimeSpan.Zero));
        var previousConnection = Environment.GetEnvironmentVariable(DatabaseProviders.ConnectionSetting);
        Environment.SetEnvironmentVariable(DatabaseProviders.ConnectionSetting, envConnection);
        try
        {
            await using var host = TestAppFactory.Create(
                TestAppFactory.NewDatabasePath(),
                "admin@example.test",
                clock,
                extraConfig: new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = extraConnection },
                configureServices: PoolTestServices());
            _ = host.CreateClient();
            TestPostgresConnectionMonitoring.ListBackendPidsForDatabase(extraDatabaseName).Count.ShouldBeGreaterThan(0);
            TestPostgresConnectionMonitoring.ListBackendPidsForDatabase(envDatabaseName).Count.ShouldBe(0);
        }
        finally
        {
            Environment.SetEnvironmentVariable(DatabaseProviders.ConnectionSetting, previousConnection);
        }
    }
}