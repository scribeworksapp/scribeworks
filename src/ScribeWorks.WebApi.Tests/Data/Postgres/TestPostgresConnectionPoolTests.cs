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

    private const int MaxIdleConnectionsAfterDispose = 2;

    [Test]
    public void TestAppFactory_WhenManyHostsDisposed_ShouldNotLeaveIdleConnectionsToThoseDatabases()
    {
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 9, 12, 0, 0, TimeSpan.Zero));
        var databaseNames = new List<string>(HostCount);
        for (var i = 0; i < HostCount; i++)
        {
            var connection = TestPostgresDatabases.CreateEmpty();
            databaseNames.Add(new NpgsqlConnectionStringBuilder(connection).Database!);
            using var host = TestAppFactory.Create(
                TestAppFactory.NewDatabasePath(),
                "admin@example.test",
                clock,
                extraConfig: new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection });
            _ = host.Services;
        }

        TestPostgresConnectionMonitoring.CountConnectionsToDatabases(databaseNames)
            .ShouldBeLessThanOrEqualTo(MaxIdleConnectionsAfterDispose);
    }

    [Test]
    public async Task TestAppFactory_WhenManyHostsDisposedAsynchronously_ShouldNotLeaveIdleConnectionsToThoseDatabases()
    {
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 10, 12, 0, 0, TimeSpan.Zero));
        var databaseNames = new List<string>(AsyncHostCount);
        for (var i = 0; i < AsyncHostCount; i++)
        {
            var connection = TestPostgresDatabases.CreateEmpty();
            databaseNames.Add(new NpgsqlConnectionStringBuilder(connection).Database!);
            await using var host = TestAppFactory.Create(
                TestAppFactory.NewDatabasePath(),
                "admin@example.test",
                clock,
                extraConfig: new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection });
            _ = host.Services;
        }

        TestPostgresConnectionMonitoring.CountConnectionsToDatabases(databaseNames)
            .ShouldBeLessThanOrEqualTo(MaxIdleConnectionsAfterDispose);
    }

    [Test]
    public void TestAppFactory_WhenNeverStarted_ShouldNotCreateTheDatabaseOrLeaveConnections()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        var databaseName = TestPostgresDatabases.DatabaseNameFor(dbPath);
        using var _ = TestAppFactory.Create(dbPath, "admin@example.test", new FakeTimeProvider());

        TestPostgresDatabases.DatabaseExists(databaseName).ShouldBeFalse();
        TestPostgresConnectionMonitoring.CountConnectionsToDatabases([databaseName]).ShouldBe(0);
    }
}