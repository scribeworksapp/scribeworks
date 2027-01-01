using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Tests.Backups.Support;
using ShipLean.Backups;
using ShipLean.Backups.Testing.Runs;

namespace ScribeWorks.WebApi.Tests.Backups.Runs;

// The package's promises, kept by the app's own run store over the app's migrated tables.
public abstract class BackupRunStoreAppTests : BackupRunStoreContract
{
    private BackupsTestHost _host = null!;

    // Settings that point a host at the database under test.
    protected abstract Dictionary<string, string?> DatabaseSettings(BackupsTestHost? first);

    [OneTimeSetUp]
    public async Task StartHost() => _host = await StartAsync(null);

    [OneTimeTearDown]
    public void StopHost() => _host.Dispose();

    protected override async Task<IBackupRunStore> CreateAsync()
    {
        await UseDbAsync(db => db.BackupRuns.ExecuteDeleteAsync());
        return _host.Services.GetRequiredService<IBackupRunStore>();
    }

    protected override Task<int> CountRowsAsync(IBackupRunStore store) => UseDbAsync(db => db.BackupRuns.CountAsync());

    [Test]
    public async Task TryAddRunning_WhenTwoHostsAskAtOnce_ShouldAddOne()
    {
        using var second = await StartAsync(_host);
        var stores = new[]
        {
            await CreateAsync(),
            second.Services.GetRequiredService<IBackupRunStore>(),
        };

        for (var round = 1; round <= Rounds; round++)
        {
            var go = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            var calls = stores.Select((store, i) => Task.Run(async () =>
            {
                await go.Task;
                return await store.TryAddRunningAsync(BackupRuns.Running(At((round * 2) + i)), default);
            })).ToList();
            go.SetResult();

            var refusals = await Task.WhenAll(calls);

            refusals.ShouldBe([null, BackupRefusal.Busy], ignoreOrder: true);
            (await CountRowsAsync(stores[0])).ShouldBe(round);
            await stores[0].CloseAbandonedAsync(await stores[1].RunningAsync(default), "next round", At(30), default);
        }
    }

    [Test]
    public async Task TryAddRunning_WhenTwoHostsAddTheSameScheduledTimeAtOnce_ShouldRefuseOneAsTaken()
    {
        using var second = await StartAsync(_host);
        var stores = new[]
        {
            await CreateAsync(),
            second.Services.GetRequiredService<IBackupRunStore>(),
        };

        for (var round = 1; round <= Rounds; round++)
        {
            var due = At(round);
            var go = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            var calls = stores.Select(store => Task.Run(async () =>
            {
                await go.Task;
                return await store.TryAddRunningAsync(BackupRuns.Scheduled(due, due), default);
            })).ToList();
            go.SetResult();

            var refusals = await Task.WhenAll(calls);

            refusals.ShouldBe([null, BackupRefusal.OccurrenceTaken], ignoreOrder: true);
            (await CountRowsAsync(stores[0])).ShouldBe(round);
            await stores[0].CloseAbandonedAsync(await stores[1].RunningAsync(default), "next round", due, default);
        }
    }

    [Test]
    public async Task TryAddRunning_WhenTheTimesHaveTicks_ShouldReadThemBack()
    {
        var store = await CreateAsync();
        var run = BackupRuns.Scheduled(Start.AddTicks(1), Start.AddTicks(1234567));

        (await store.TryAddRunningAsync(run, default)).ShouldBeNull();

        ShouldBeRow(await RowAsync(store, run.Id), run);
        (await store.LatestOccurrenceAsync(default)).ShouldBe(run.ScheduledFor);
    }

    // No settings, so nothing but the test writes to the run log.
    private async Task<BackupsTestHost> StartAsync(BackupsTestHost? first)
    {
        var host = await BackupsTestHost.StartAsync(BackupParts.RunStore, DatabaseSettings(first));
        host.FakeConfig.Config = null;
        return host;
    }

    private async Task<T> UseDbAsync<T>(Func<AppDbContext, Task<T>> use)
    {
        using var scope = _host.Services.CreateScope();
        return await use(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }
}
