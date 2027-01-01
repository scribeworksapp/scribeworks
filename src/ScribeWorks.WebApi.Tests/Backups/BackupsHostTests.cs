using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Backups.Copying;
using ScribeWorks.WebApi.Tests.Backups.Support;
using ScribeWorks.WebApi.Tests.Support;
using ShipLean.Backups;
using ShipLean.Backups.Locking;
using ShipLean.Backups.Schedule;

namespace ScribeWorks.WebApi.Tests.Backups;

// K1: what the app registers, on both databases.
[TestFixture]
public class BackupsHostTests
{
    [Test]
    [SqliteOnly("The host under test is on SQLite.")]
    public async Task Host_WhenOnSqlite_ShouldHaveOneDatabaseAndAnInProcessLockAndNoSchedule()
    {
        using var host = await BackupsTestHost.StartAsync(BackupParts.All);

        var registered = Registered(host);

        registered.ShouldBe(new Registrations(typeof(AppBackupDatabase), "sqlite", typeof(InProcessBackupLock), 1, 0));
    }

    [Test]
    [RequiresTestPostgres]
    public async Task Host_WhenOnPostgres_ShouldHaveOneDatabaseAndAPostgresLockAndNoSchedule()
    {
        using var host = await BackupsTestHost.StartAsync(
            BackupParts.All,
            new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = TestPostgresDatabases.CreateEmpty() });

        var registered = Registered(host);

        registered.ShouldBe(new Registrations(typeof(AppBackupDatabase), "dump", typeof(PostgresBackupLock), 1, 0));
    }

    // Single() throws on none and on two. The worker is registered beside the schedule, so the list of hosted services would
    // have shown a schedule.
    private static Registrations Registered(BackupsTestHost host)
    {
        var database = host.Services.GetServices<IBackupDatabase>().Single();
        var hosted = host.Services.GetServices<IHostedService>().ToList();
        return new Registrations(
            database.GetType(),
            database.Extension,
            host.Services.GetServices<IBackupLock>().Single().GetType(),
            hosted.OfType<BackupWorker>().Count(),
            hosted.OfType<BackupScheduleService>().Count());
    }

    private sealed record Registrations(Type Database, string Extension, Type Lock, int Workers, int Schedules);
}
