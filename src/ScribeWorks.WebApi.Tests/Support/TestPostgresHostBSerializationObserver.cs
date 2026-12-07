using Npgsql;

namespace ScribeWorks.WebApi.Tests.Support;

public sealed class TestPostgresHostBSerializationObserver : IAsyncDisposable
{
    public const string SeedingNotSerializedMessage =
        "Built-in template seeding must run under the migration advisory lock: host B reached seed insert overlap or finished startup without waiting on that lock.";

    private readonly NpgsqlConnection _admin;

    public TestPostgresHostBSerializationObserver()
    {
        _admin = new NpgsqlConnection(TestPostgresServer.AdminConnectionString);
        _admin.Open();
    }

    public async Task WaitForAdvisoryLockWaiterOrFailFastAsync(
        string databaseName,
        BuiltInSeedRaceState raceState,
        Task hostATask,
        Task hostBTask,
        TestPostgresHostWaitBudget budget,
        bool treatRowLockWaiterAsSerializationFailure = false,
        CancellationToken cancellationToken = default)
    {
        var operation =
            $"host B reaching the advisory lock or seed insert on {databaseName}";
        while (true)
        {
            cancellationToken.ThrowIfCancellationRequested();
            budget.ThrowIfExpired(operation);

            TestPostgresHostWait.ThrowIfHostStartupCompleted(hostATask, "Host A");
            if (hostBTask.IsFaulted || hostBTask.IsCanceled)
            {
                TestPostgresHostWait.ThrowIfHostStartupCompleted(hostBTask, "Host B");
            }

            if (hostBTask.IsCompleted)
            {
                throw new InvalidOperationException(SeedingNotSerializedMessage);
            }

            if (raceState.OverlapDetected)
            {
                throw new InvalidOperationException(SeedingNotSerializedMessage);
            }

            if (treatRowLockWaiterAsSerializationFailure
                && TestPostgresRowLockMonitoring.HasRowOrTransactionLockWaiter(databaseName))
            {
                throw new InvalidOperationException(SeedingNotSerializedMessage);
            }

            if (TestPostgresAdvisoryLockMonitoring.HasAdvisoryLockWaiter(databaseName, _admin))
            {
                return;
            }

            await Task.Yield();
        }
    }

    public async Task WaitForAdvisoryLockWaiterOrFailFastAsync(
        string databaseName,
        BuiltInSeedRaceState raceState,
        Task hostATask,
        Task hostBTask,
        bool treatRowLockWaiterAsSerializationFailure = false,
        TimeSpan? timeout = null,
        CancellationToken cancellationToken = default)
    {
        var started = Environment.TickCount64;
        var limit = timeout ?? TestPostgresHostWait.DefaultJoinTimeout;
        while (true)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (Environment.TickCount64 - started > limit.TotalMilliseconds)
            {
                throw new InvalidOperationException(
                    $"host B never reached the advisory lock or seed insert on {databaseName} within {limit}.");
            }

            TestPostgresHostWait.ThrowIfHostStartupCompleted(hostATask, "Host A");
            if (hostBTask.IsFaulted || hostBTask.IsCanceled)
            {
                TestPostgresHostWait.ThrowIfHostStartupCompleted(hostBTask, "Host B");
            }

            if (hostBTask.IsCompleted)
            {
                throw new InvalidOperationException(SeedingNotSerializedMessage);
            }

            if (raceState.OverlapDetected)
            {
                throw new InvalidOperationException(SeedingNotSerializedMessage);
            }

            if (treatRowLockWaiterAsSerializationFailure
                && TestPostgresRowLockMonitoring.HasRowOrTransactionLockWaiter(databaseName))
            {
                throw new InvalidOperationException(SeedingNotSerializedMessage);
            }

            if (TestPostgresAdvisoryLockMonitoring.HasAdvisoryLockWaiter(databaseName, _admin))
            {
                return;
            }

            await Task.Yield();
        }
    }

    public ValueTask DisposeAsync()
    {
        _admin.Close();
        _admin.Dispose();
        return ValueTask.CompletedTask;
    }
}