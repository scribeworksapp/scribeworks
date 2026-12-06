using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using UserEntity = ScribeWorks.WebApi.Features.Accounts.User;
using ScribeWorks.WebApi.Features.Summaries.Templates;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Data.Postgres;

[RequiresTestPostgres]
[TestFixture]
public sealed class DatabaseSetupPostgresTests
{
    [Test]
    public void EnsurePostgresConnectionSupported_WhenMultiplexing_ShouldRejectConnectionString()
    {
        var builder = new Npgsql.NpgsqlConnectionStringBuilder(TestPostgresServer.AdminConnectionString)
        {
            Database = "postgres",
            Multiplexing = true,
        };
        var act = () => DatabaseSetup.EnsurePostgresConnectionSupported(builder.ConnectionString);
        act.ShouldThrow<InvalidOperationException>().Message.ShouldContain("Multiplexing");
    }

    [Test]
    public async Task Postgres_WhenConfigureDbContextRegistersInterceptors_ShouldApplyThroughAppDbContext()
    {
        var connection = TestPostgresDatabases.CreateEmpty();
        var commandInterceptor = new CountingCommandInterceptor();
        var saveChangesInterceptor = new CountingSaveChangesInterceptor();
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 5, 12, 0, 0, TimeSpan.Zero));
        await using var factory = TestAppFactory.Create(
            TestAppFactory.NewDatabasePath(),
            "admin@example.test",
            clock,
            extraConfig: new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection },
            configureServices: services => services.ConfigureDbContext<AppDbContext>(options =>
                options.AddInterceptors(commandInterceptor, saveChangesInterceptor)));

        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        commandInterceptor.Reset();
        saveChangesInterceptor.Reset();
        _ = await db.Users.CountAsync();
        commandInterceptor.Commands.ShouldBeGreaterThan(0);

        db.Users.Add(new UserEntity
        {
            Id = Guid.NewGuid(),
            Email = "interceptors@example.test",
            Name = "Interceptors",
            CreatedAt = clock.GetUtcNow(),
            State = UserState.Approved,
        });
        await db.SaveChangesAsync();
        saveChangesInterceptor.Saves.ShouldBe(1);
    }

    [Test]
    public async Task Postgres_WhenTwoHostsStartConcurrentlyOnFreshDatabase_ShouldSeedBuiltInsOnce()
    {
        var connection = TestPostgresDatabases.CreateEmpty();
        var extra = new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection };
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 6, 12, 0, 0, TimeSpan.Zero));
        var pathA = TestAppFactory.NewDatabasePath();
        var pathB = TestAppFactory.NewDatabasePath();

        await Task.WhenAll(
            Task.Run(() =>
            {
                using var host = TestAppFactory.Create(pathA, "admin@example.test", clock, extraConfig: extra);
                _ = host.Services;
            }),
            Task.Run(() =>
            {
                using var host = TestAppFactory.Create(pathB, "admin@example.test", clock, extraConfig: extra);
                _ = host.Services;
            }));

        await using var verify = TestAppFactory.Create(
            TestAppFactory.NewDatabasePath(),
            "admin@example.test",
            clock,
            extraConfig: extra);
        await using var scope = verify.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var builtInKeys = await db.SummaryTemplates
            .Where(t => t.BuiltInKey != null)
            .Select(t => t.BuiltInKey!)
            .ToListAsync();
        builtInKeys.Count.ShouldBe(BuiltInTemplates.All.Count);
        builtInKeys.ShouldBe(BuiltInTemplates.All.Select(t => t.Key), ignoreOrder: true);
    }

    [Test]
    public async Task Postgres_WhenMigratedViaDesignTimeFactoryInCustomSchema_ShouldStartWithoutReMigrating()
    {
        const string schema = "sw_review";
        var baseConnection = TestPostgresDatabases.CreateEmpty();
        var builder = new Npgsql.NpgsqlConnectionStringBuilder(baseConnection);
        await using (var conn = new Npgsql.NpgsqlConnection(baseConnection))
        {
            await conn.OpenAsync();
            await using var createSchema = new Npgsql.NpgsqlCommand($"CREATE SCHEMA IF NOT EXISTS \"{schema}\"", conn);
            await createSchema.ExecuteNonQueryAsync();
        }

        builder.SearchPath = schema;
        var reviewConnection = builder.ConnectionString;
        var previous = Environment.GetEnvironmentVariable(PostgresAppDbContextFactory.DesignTimeConnectionSetting);
        Environment.SetEnvironmentVariable(PostgresAppDbContextFactory.DesignTimeConnectionSetting, reviewConnection);
        try
        {
            await using (var designTime = new PostgresAppDbContextFactory().CreateDbContext([]))
            {
                await designTime.Database.MigrateAsync();
            }

            var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 7, 12, 0, 0, TimeSpan.Zero));
            await using var host = TestAppFactory.Create(
                TestAppFactory.NewDatabasePath(),
                "admin@example.test",
                clock,
                extraConfig: new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = reviewConnection });
            _ = host.Services;
            await using var scope = host.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.Database.GetAppliedMigrationsAsync()).ShouldNotBeEmpty();
        }
        finally
        {
            Environment.SetEnvironmentVariable(PostgresAppDbContextFactory.DesignTimeConnectionSetting, previous);
        }
    }

    private sealed class CountingCommandInterceptor : DbCommandInterceptor
    {
        public int Commands { get; private set; }

        public void Reset() => Commands = 0;

        public override InterceptionResult<DbDataReader> ReaderExecuting(
            DbCommand command,
            CommandEventData eventData,
            InterceptionResult<DbDataReader> result)
        {
            Commands++;
            return base.ReaderExecuting(command, eventData, result);
        }

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
            DbCommand command,
            CommandEventData eventData,
            InterceptionResult<DbDataReader> result,
            CancellationToken cancellationToken = default)
        {
            Commands++;
            return base.ReaderExecutingAsync(command, eventData, result, cancellationToken);
        }
    }

    private sealed class CountingSaveChangesInterceptor : SaveChangesInterceptor
    {
        public int Saves { get; private set; }

        public void Reset() => Saves = 0;

        public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
        {
            Saves++;
            return base.SavingChanges(eventData, result);
        }

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData,
            InterceptionResult<int> result,
            CancellationToken cancellationToken = default)
        {
            Saves++;
            return base.SavingChangesAsync(eventData, result, cancellationToken);
        }
    }
}