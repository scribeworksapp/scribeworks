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
        CancellationToken cancellationToken = default)
    {
        while (true)
        {
            cancellationToken.ThrowIfCancellationRequested();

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