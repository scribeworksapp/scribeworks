using System.Data.Common;
using System.Runtime.ExceptionServices;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using UserEntity = ScribeWorks.WebApi.Features.Accounts.User;
using ScribeWorks.WebApi.Features.Summaries.Templates;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Tests.Support;
using Npgsql;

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
    public async Task Postgres_WhenConfigureDbContextRuns_ShouldUseTheNpgsqlBuilder()
    {
        var sawNpgsql = false;
        var sawSqlite = false;
        var connection = TestPostgresDatabases.CreateEmpty();
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 11, 12, 0, 0, TimeSpan.Zero));
        await using var factory = TestAppFactory.Create(
            TestAppFactory.NewDatabasePath(),
            "admin@example.test",
            clock,
            extraConfig: new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection },
            configureServices: services => services.ConfigureDbContext<AppDbContext>((_, options) =>
            {
                sawSqlite = options.Options.Extensions.Any(extension =>
                    (extension.GetType().FullName ?? string.Empty).Contains("Sqlite", StringComparison.Ordinal));
                sawNpgsql = options.Options.Extensions.Any(extension =>
                    (extension.GetType().FullName ?? string.Empty).Contains("Npgsql", StringComparison.Ordinal));
            }));

        _ = factory.Services;
        sawNpgsql.ShouldBeTrue();
        sawSqlite.ShouldBeFalse();
    }

    [Test]
    public async Task Postgres_WhenHostStarts_ShouldKeepApplicationServiceProviderOnEfOptions()
    {
        var connection = TestPostgresDatabases.CreateEmpty();
        await using var factory = TestAppFactory.Create(
            TestAppFactory.NewDatabasePath(),
            "admin@example.test",
            new FakeTimeProvider(new DateTimeOffset(2026, 6, 11, 12, 30, 0, TimeSpan.Zero)),
            extraConfig: new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection });
        _ = factory.Services;
        await using var scope = factory.Services.CreateAsyncScope();
        var options = scope.ServiceProvider.GetRequiredService<DbContextOptions<PostgresAppDbContext>>();
        var core = options.FindExtension<CoreOptionsExtension>();
        core.ShouldNotBeNull();
        var applicationServices = core.ApplicationServiceProvider;
        applicationServices.ShouldNotBeNull();
        applicationServices.GetService<ILoggerFactory>()
            .ShouldBeSameAs(factory.Services.GetService<ILoggerFactory>());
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
    public async Task Postgres_WhenConcurrentHostsReachBuiltInSeed_ShouldSerializeInsideMigrationAdvisoryLock()
    {
        var budget = TestPostgresHostWaitBudget.Start();
        var connection = TestPostgresDatabases.CreateEmpty();
        var databaseName = new NpgsqlConnectionStringBuilder(connection).Database!;
        var extra = new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection };
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 12, 12, 0, 0, TimeSpan.Zero));
        var sharedHolder = new BuiltInSeedRaceStateHolder();
        Task? hostATask = null;
        Task? hostBTask = null;
        try
        {
            hostATask = Task.Run(() =>
            {
                using var host = CreateHostWithSeedInterceptor(extra, clock, sharedHolder, hostId: 1);
                _ = host.Services;
            });

            await TestPostgresHostWait.AwaitSignalOrHostFaultAsync(
                sharedHolder.State.FirstHostHeldAtSeedInsert,
                hostATask,
                "Host A",
                budget);

            hostBTask = Task.Run(() =>
            {
                using var host = CreateHostWithSeedInterceptor(extra, clock, sharedHolder, hostId: 2);
                _ = host.Services;
            });

            await using var serializationObserver = new TestPostgresHostBSerializationObserver();
            await serializationObserver.WaitForAdvisoryLockWaiterOrFailFastAsync(
                databaseName,
                sharedHolder.State,
                hostATask,
                hostBTask,
                budget);

            sharedHolder.State.OverlapDetected.ShouldBeFalse();
            hostBTask.IsCompleted.ShouldBeFalse();
            sharedHolder.State.ReleaseFirstHost();
            await TestPostgresHostWait.AwaitTaskAsync(hostATask, "Host A", budget);
            await TestPostgresHostWait.AwaitTaskAsync(hostBTask, "Host B", budget);

            await using var verify = TestAppFactory.Create(TestAppFactory.NewDatabasePath(), "admin@example.test", clock, extraConfig: extra);
            await using var scope = verify.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.SummaryTemplates.CountAsync(t => t.BuiltInKey != null))
                .ShouldBe(BuiltInTemplates.All.Count);
        }
        finally
        {
            sharedHolder.State.ReleaseFirstHost();
            await JoinBothTeardownsAsync(
                () => JoinHostTeardownInFinallyAsync(hostATask, "host A did not stop within teardown", budget),
                () => JoinHostTeardownInFinallyAsync(hostBTask, "host B did not stop within teardown", budget));
        }
    }

    [Test]
    public async Task Postgres_WhenTeardownNeverCompletes_ShouldFailWithinSharedTestBudget()
    {
        var budget = TestPostgresHostWaitBudget.Start(TimeSpan.FromSeconds(2));
        var hang = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously).Task;
        var failure = await Should.ThrowAsync<InvalidOperationException>(async () =>
        {
            await TestPostgresHostWait.JoinTeardownAsync(hang, "never-completing teardown", budget);
        });
        failure.Message.ShouldContain("never-completing teardown");
        failure.Message.ShouldContain("time budget");
    }

    [Test]
    public async Task Postgres_WhenFirstHostTeardownFaults_ShouldStillJoinTheSecondHost()
    {
        var budget = TestPostgresHostWaitBudget.Start(TimeSpan.FromSeconds(2));
        var hostA = Task.FromException(new InvalidOperationException("host A boom"));
        var hostB = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously).Task;
        var started = Environment.TickCount64;
        var failure = await Should.ThrowAsync<InvalidOperationException>(async () =>
        {
            await JoinBothTeardownsAsync(
                () => JoinHostTeardownInFinallyAsync(hostA, "host A teardown", budget),
                () => JoinHostTeardownInFinallyAsync(hostB, "host B teardown", budget));
        });
        failure.Message.ShouldContain("host A teardown");
        (Environment.TickCount64 - started).ShouldBeGreaterThan(1000);
    }

    [Test]
    public async Task Postgres_WhenHostAFailsBeforeBuiltInSeedGate_ShouldFailFastWithHostAError()
    {
        var connection = TestPostgresDatabases.CreateEmpty();
        var brokenHostExtra = new Dictionary<string, string?>
        {
            [DatabaseProviders.ConnectionSetting] = connection,
            [TrustedProxiesSetup.CONFIG_KEY] = "proxy.internal",
        };
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 12, 12, 10, 0, TimeSpan.Zero));
        var sharedHolder = new BuiltInSeedRaceStateHolder();
        var hostATask = Task.Run(() =>
        {
            using var host = CreateHostWithSeedInterceptor(brokenHostExtra, clock, sharedHolder, hostId: 1);
            _ = host.Services;
        });

        var neverReachedSeedGate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously).Task;
        var failure = await Should.ThrowAsync<InvalidOperationException>(async () =>
        {
            await TestPostgresHostWait.AwaitSignalOrHostFaultAsync(
                neverReachedSeedGate,
                hostATask,
                "Host A",
                TimeSpan.FromSeconds(30));
        });
        failure.Message.ShouldContain("Host A startup failed before the expected synchronization point");
        failure.InnerException!.Message.ShouldContain($"{TrustedProxiesSetup.CONFIG_KEY} has '");
    }

    [Test]
    public async Task Postgres_WhenSingleStatementBatchesAndAdvisoryLockOn_ShouldSerializeHostBOnAdvisoryLock()
    {
        var budget = TestPostgresHostWaitBudget.Start();
        var connection = TestPostgresDatabases.CreateEmpty();
        var databaseName = new NpgsqlConnectionStringBuilder(connection).Database!;
        var extra = new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection };
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 12, 12, 15, 0, TimeSpan.Zero));
        var sharedHolder = new BuiltInSeedRaceStateHolder();
        Task? hostATask = null;
        Task? hostBTask = null;
        try
        {
            hostATask = Task.Run(() =>
            {
                using var host = CreateHostWithSeedInterceptor(extra, clock, sharedHolder, hostId: 1, singleStatementBatches: true);
                _ = host.Services;
            });

            await TestPostgresHostWait.AwaitSignalOrHostFaultAsync(
                sharedHolder.State.FirstHostHeldAtSeedInsert,
                hostATask,
                "Host A",
                budget);

            hostBTask = Task.Run(() =>
            {
                using var host = CreateHostWithSeedInterceptor(extra, clock, sharedHolder, hostId: 2, singleStatementBatches: true);
                _ = host.Services;
            });

            await using var serializationObserver = new TestPostgresHostBSerializationObserver();
            await serializationObserver.WaitForAdvisoryLockWaiterOrFailFastAsync(
                databaseName,
                sharedHolder.State,
                hostATask,
                hostBTask,
                budget);

            sharedHolder.State.OverlapDetected.ShouldBeFalse();
            hostBTask.IsCompleted.ShouldBeFalse();
            sharedHolder.State.ReleaseFirstHost();
            await TestPostgresHostWait.AwaitTaskAsync(hostATask, "Host A", budget);
            await TestPostgresHostWait.AwaitTaskAsync(hostBTask, "Host B", budget);
        }
        finally
        {
            sharedHolder.State.ReleaseFirstHost();
            await JoinBothTeardownsAsync(
                () => JoinHostTeardownInFinallyAsync(hostATask, "host A did not stop within teardown", budget),
                () => JoinHostTeardownInFinallyAsync(hostBTask, "host B did not stop within teardown", budget));
        }
    }

    [Test]
    public async Task Postgres_WhenSingleStatementBatchesAndAdvisoryLockOff_ShouldFailFastOnRowLockOverlap()
    {
        var connection = TestPostgresDatabases.CreateEmpty();
        var databaseName = new NpgsqlConnectionStringBuilder(connection).Database!;
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 12, 12, 20, 0, TimeSpan.Zero));
        var holder = new BuiltInSeedRaceStateHolder();
        await using var factoryA = CreateHostWithSeedInterceptor(
            new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection },
            clock,
            holder,
            hostId: 1,
            singleStatementBatches: true);
        await using var factoryB = CreateHostWithSeedInterceptor(
            new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection },
            clock,
            holder,
            hostId: 2,
            singleStatementBatches: true);
        await BootHostPastFirstSeedGateAsync(factoryA, holder);
        _ = factoryB.Services;

        holder.ResetForNextAttempt();
        var raceState = holder.State;
        await TestPostgresStartupSeeding.ClearBuiltInTemplatesAsync(factoryA.Services);

        Task? seedATask = null;
        Task? seedBTask = null;
        var budget = TestPostgresHostWaitBudget.Start();
        try
        {
            seedATask = Task.Run(() => TestPostgresStartupSeeding.SeedOutsideMigrationAdvisoryLockAsync(factoryA.Services));
            await TestPostgresHostWait.AwaitTaskAsync(raceState.FirstHostHeldAtSeedInsert, "host A first seed insert", budget);
            seedBTask = Task.Run(() => TestPostgresStartupSeeding.SeedOutsideMigrationAdvisoryLockAsync(factoryB.Services));

            await using var serializationObserver = new TestPostgresHostBSerializationObserver();
            var failure = await Should.ThrowAsync<InvalidOperationException>(async () =>
            {
                await serializationObserver.WaitForAdvisoryLockWaiterOrFailFastAsync(
                    databaseName,
                    raceState,
                    seedATask,
                    seedBTask,
                    budget,
                    treatRowLockWaiterAsSerializationFailure: true);
            });
            failure.Message.ShouldBe(TestPostgresHostBSerializationObserver.SeedingNotSerializedMessage);
        }
        finally
        {
            raceState.ReleaseFirstHost();
            await JoinBothTeardownsAsync(
                () => JoinUnlockedSeedTeardownAsync(seedATask, "host A seed did not stop within teardown", budget),
                () => JoinUnlockedSeedTeardownAsync(seedBTask, "host B seed did not stop within teardown", budget));
        }
    }

    [Test]
    public async Task Postgres_WhenUnlockedSeedingRunsConcurrently_ShouldDetectOverlapAcrossTenRuns()
    {
        var connection = TestPostgresDatabases.CreateEmpty();
        var extra = new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection };
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 12, 12, 45, 0, TimeSpan.Zero));
        var holder = new BuiltInSeedRaceStateHolder();
        await using var factoryA = CreateHostWithSeedInterceptor(extra, clock, holder, hostId: 1);
        await using var factoryB = CreateHostWithSeedInterceptor(extra, clock, holder, hostId: 2);
        await BootHostPastFirstSeedGateAsync(factoryA, holder);
        _ = factoryB.Services;
        for (var attempt = 0; attempt < 10; attempt++)
        {
            (await RunUnlockedConcurrentSeedOverlapAttemptAsync(factoryA, factoryB, holder, delaySecondHost: false)).ShouldBeTrue();
        }
    }

    [Test]
    public async Task Postgres_WhenUnlockedSeedingRunsConcurrentlyAndSecondHostIsDelayed_ShouldDetectOverlapAcrossTenRuns()
    {
        var connection = TestPostgresDatabases.CreateEmpty();
        var extra = new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection };
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 12, 12, 50, 0, TimeSpan.Zero));
        var holder = new BuiltInSeedRaceStateHolder();
        await using var factoryA = CreateHostWithSeedInterceptor(extra, clock, holder, hostId: 1);
        await using var factoryB = CreateHostWithSeedInterceptor(extra, clock, holder, hostId: 2);
        await BootHostPastFirstSeedGateAsync(factoryA, holder);
        _ = factoryB.Services;
        for (var attempt = 0; attempt < 10; attempt++)
        {
            (await RunUnlockedConcurrentSeedOverlapAttemptAsync(factoryA, factoryB, holder, delaySecondHost: true)).ShouldBeTrue();
        }
    }

    private static async Task BootHostPastFirstSeedGateAsync(
        WebApplicationFactory<ApiMarker> factory,
        BuiltInSeedRaceStateHolder holder)
    {
        var budget = TestPostgresHostWaitBudget.Start();
        var boot = Task.Run(() => { _ = factory.Services; });
        await TestPostgresHostWait.AwaitTaskAsync(holder.State.FirstHostHeldAtSeedInsert, "host A first seed insert", budget);
        holder.State.ReleaseFirstHost();
        await TestPostgresHostWait.AwaitTaskAsync(boot, "host A startup", budget);
        holder.ResetForNextAttempt();
    }

    private static WebApplicationFactory<ApiMarker> CreateHostWithSeedInterceptor(
        Dictionary<string, string?> extra,
        FakeTimeProvider clock,
        BuiltInSeedRaceStateHolder holder,
        int hostId,
        bool singleStatementBatches = false)
        => TestAppFactory.Create(
            TestAppFactory.NewDatabasePath(),
            "admin@example.test",
            clock,
            extraConfig: extra,
            configureServices: services =>
            {
                services.AddSingleton(holder);
                if (singleStatementBatches)
                {
                    services.AddSingleton<IDbContextOptionsConfiguration<AppDbContext>, SingleStatementBatchDbContextOptionsConfiguration>();
                }

                services.ConfigureDbContext<AppDbContext>(
                    (_, options) => options.AddInterceptors(new BuiltInSeedInsertInterceptor(holder, hostId)));
            });

    private static async Task<bool> RunUnlockedConcurrentSeedOverlapAttemptAsync(
        WebApplicationFactory<ApiMarker> factoryA,
        WebApplicationFactory<ApiMarker> factoryB,
        BuiltInSeedRaceStateHolder holder,
        bool delaySecondHost)
    {
        var budget = TestPostgresHostWaitBudget.Start();
        holder.ResetForNextAttempt();
        var raceState = holder.State;
        var databaseName = new NpgsqlConnectionStringBuilder(
            factoryA.Services.GetRequiredService<IConfiguration>()[DatabaseProviders.ConnectionSetting]!).Database!;
        await TestPostgresStartupSeeding.ClearBuiltInTemplatesAsync(factoryA.Services);

        Task? seedATask = null;
        Task? seedBTask = null;
        try
        {
            seedATask = Task.Run(() => TestPostgresStartupSeeding.SeedOutsideMigrationAdvisoryLockAsync(factoryA.Services));
            await TestPostgresHostWait.AwaitTaskAsync(raceState.FirstHostHeldAtSeedInsert, "host A first seed insert", budget);
            if (delaySecondHost)
            {
                await Task.Yield();
                await Task.Yield();
            }

            seedBTask = Task.Run(() => TestPostgresStartupSeeding.SeedOutsideMigrationAdvisoryLockAsync(factoryB.Services));
            await TestPostgresHostWait.AwaitTaskAsync(
                AwaitUnlockedOverlapSignalAsync(raceState, databaseName, seedBTask, budget),
                "unlocked seed overlap signal",
                budget);
            var overlapFailure = raceState.OverlapDetected;
            overlapFailure |= await JoinUnlockedSeedTaskAsync(seedATask, budget);
            if (seedBTask != null)
            {
                overlapFailure |= await JoinUnlockedSeedTaskAsync(seedBTask, budget);
            }

            return overlapFailure;
        }
        finally
        {
            raceState.ReleaseFirstHost();
            await JoinBothTeardownsAsync(
                () => JoinUnlockedSeedTeardownAsync(seedATask, "host A seed did not stop within teardown", budget),
                () => JoinUnlockedSeedTeardownAsync(seedBTask, "host B seed did not stop within teardown", budget));
        }
    }

    private static async Task<bool> JoinUnlockedSeedTaskAsync(Task seedTask, TestPostgresHostWaitBudget budget)
    {
        try
        {
            await TestPostgresHostWait.AwaitTaskAsync(seedTask, "unlocked seed task", budget);
            return false;
        }
        catch (Exception ex) when (IsUnlockedSeedOverlapFailure(ex))
        {
            return true;
        }
    }

    private static bool IsUnlockedSeedOverlapFailure(Exception exception)
        => exception.GetBaseException() is PostgresException { SqlState: "40P01" or "23505" };

    private static async Task JoinBothTeardownsAsync(Func<Task> joinFirst, Func<Task> joinSecond)
    {
        Exception? firstFailure = null;
        try
        {
            await joinFirst();
        }
        catch (Exception ex)
        {
            firstFailure = ex;
        }

        try
        {
            await joinSecond();
        }
        catch (Exception ex)
        {
            firstFailure ??= ex;
        }

        if (firstFailure != null)
        {
            ExceptionDispatchInfo.Capture(firstFailure).Throw();
        }
    }

    private static async Task JoinHostTeardownInFinallyAsync(
        Task? hostTask,
        string teardownLabel,
        TestPostgresHostWaitBudget budget)
    {
        if (hostTask == null)
        {
            return;
        }

        if (hostTask.IsCompleted && (hostTask.IsFaulted || hostTask.IsCanceled))
        {
            TestPostgresHostWait.ThrowIfHostStartupCompleted(hostTask, teardownLabel);
        }

        await TestPostgresHostWait.JoinTeardownAsync(hostTask, teardownLabel, budget);
    }

    private static async Task JoinUnlockedSeedTeardownAsync(
        Task? seedTask,
        string teardownLabel,
        TestPostgresHostWaitBudget budget)
    {
        if (seedTask == null)
        {
            return;
        }

        if (seedTask.IsFaulted && seedTask.Exception is { } aggregate)
        {
            foreach (var inner in aggregate.InnerExceptions)
            {
                if (IsUnlockedSeedOverlapFailure(inner))
                {
                    return;
                }
            }
        }

        try
        {
            await TestPostgresHostWait.JoinTeardownAsync(seedTask, teardownLabel, budget);
        }
        catch (Exception ex)
        {
            if (!IsUnlockedSeedOverlapFailure(ex))
            {
                throw;
            }
        }
    }

    private static async Task AwaitUnlockedOverlapSignalAsync(
        BuiltInSeedRaceState raceState,
        string databaseName,
        Task seedBTask,
        TestPostgresHostWaitBudget budget)
    {
        while (!raceState.OverlapDetected)
        {
            budget.ThrowIfExpired($"unlocked built-in seed overlap on database {databaseName}");

            if (raceState.OverlapDetectedTask.IsCompleted)
            {
                await raceState.OverlapDetectedTask;
                return;
            }

            if (TestPostgresRowLockMonitoring.HasRowOrTransactionLockWaiter(databaseName))
            {
                raceState.MarkOverlapAndReleaseFirstHost();
                return;
            }

            if (seedBTask.IsCompleted)
            {
                raceState.ReleaseFirstHost();
                return;
            }

            await Task.Yield();
        }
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