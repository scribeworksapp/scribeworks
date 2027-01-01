using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Backups.Data;
using ScribeWorks.WebApi.Features.Backups.Settings;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Tests.Backups.Admin;
using ScribeWorks.WebApi.Tests.Backups.Support;
using ScribeWorks.WebApi.Tests.Support;
using ShipLean.Backups;
using ShipLean.Backups.Schedule;

namespace ScribeWorks.WebApi.Tests.Backups.Restore.Journeys;

// Servers that keep the schedule service. The test moves their clock and waits for what the run log then holds.
[TestFixture]
public class ScheduleJourneyTests
{
    private static readonly DateTimeOffset DUE = new(2027, 1, 2, 2, 0, 0, TimeSpan.Zero);

    [Test]
    [RequiresTestPostgres]
    public async Task Schedule_WhenItIsDue_ShouldRunOnceAcrossTwoHosts()
    {
        var config = new Dictionary<string, string?>
        {
            [DatabaseProviders.ConnectionSetting] = TestPostgresDatabases.CreateEmpty(),
        };
        CountingConfigReader? firstReader = null;
        CountingConfigReader? secondReader = null;
        using var first = await Journey.StartAsync(config, services => KeepSchedule(services, reader => firstReader = reader));
        await BackupsApi.SaveAsync(first, BackupsApi.Folder(first));
        var secondDb = TestAppFactory.NewDatabasePath();
        var secondConfig = new Dictionary<string, string?>(config);
        Journey.AddAccount(secondConfig);
        secondConfig[FileBlobStore.BLOB_PATH_SETTING] = first.BlobFolder;
        try
        {
            await using var second = TestAppFactory.Create(
                secondDb, BackupsTestHost.ADMIN_EMAIL, first.Clock, secondConfig,
                configureServices: services => KeepSchedule(services, reader => secondReader = reader));
            _ = second.Services;

            first.Clock.Advance(DUE - first.Clock.GetUtcNow());
            await Journey.TickUntilAsync(first, async () => (await RunsAsync(first)).Count > 0);
            await first.WaitUntilIdleAsync();
            var firstSeen = firstReader!.Reads;
            var secondSeen = secondReader!.Reads;
            await Journey.TickUntilAsync(first, () => Task.FromResult(firstReader.Reads > firstSeen + 1 && secondReader.Reads > secondSeen + 1));
            await first.WaitUntilIdleAsync();

            var run = (await RunsAsync(first)).ShouldHaveSingleItem();
            run.TriggerKind.ShouldBe(BackupTriggerKind.Scheduled);
            run.ScheduledFor.ShouldBe(DUE);
            run.State.ShouldBe(BackupRunState.Succeeded, run.Error);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(secondDb);
        }
    }

    [Test]
    public async Task Schedule_WhenSwitchedOffInTheDatabase_ShouldNotRun()
    {
        CountingConfigReader? reader = null;
        using var host = await Journey.StartAsync(configureServices: services => KeepSchedule(services, created => reader = created));
        await BackupsApi.SaveAsync(host, BackupsApi.Folder(host));
        // The restore guide's SQL.
        await ExecuteAsync(host, """UPDATE "BackupSettings" SET "Enabled" = false""");

        host.Clock.Advance(DUE - host.Clock.GetUtcNow());
        var seen = reader!.Reads;
        await Journey.TickUntilAsync(host, () => Task.FromResult(reader.Reads > seen + 2));

        (await RunsAsync(host)).ShouldBeEmpty();

        // Switched on again, the same server makes up that run: it was only the switch that held it back.
        await ExecuteAsync(host, """UPDATE "BackupSettings" SET "Enabled" = true""");
        await Journey.TickUntilAsync(host, async () => (await RunsAsync(host)).Count > 0);
        await host.WaitUntilIdleAsync();
        (await RunsAsync(host)).ShouldHaveSingleItem().ScheduledFor.ShouldBe(DUE);
    }

    private static void KeepSchedule(IServiceCollection services, Action<CountingConfigReader> created)
    {
        services.AddHostedService<BackupScheduleService>();
        services.RemoveAll<IBackupConfigReader>();
        services.AddSingleton<IBackupConfigReader>(provider =>
        {
            var reader = new CountingConfigReader(new BackupConfigReader(provider.GetRequiredService<IServiceScopeFactory>()));
            created(reader);
            return reader;
        });
    }

    private static async Task<List<BackupRunRow>> RunsAsync(BackupsTestHost host)
    {
        using var scope = host.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().BackupRuns.AsNoTracking().ToListAsync();
    }

    private static async Task ExecuteAsync(BackupsTestHost host, string sql)
    {
        using var scope = host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.Database.ExecuteSqlRawAsync(sql)).ShouldBe(1);
    }
}
