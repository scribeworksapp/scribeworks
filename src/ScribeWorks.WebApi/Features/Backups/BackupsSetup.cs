using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Backups.Copying;
using ScribeWorks.WebApi.Features.Backups.Runs;
using ScribeWorks.WebApi.Features.Backups.Settings;
using ShipLean.Backups;
using ShipLean.Backups.Locking;

namespace ScribeWorks.WebApi.Features.Backups;

// Scheduled, encrypted backups: the engine is the ShipLean.Backups package, and these are the parts it asks this app for.
public static class BackupsSetup
{
    public const string METER_NAME = "ScribeWorks.Backups";

    // The restore commands use the same names as the server.
    public static readonly BackupsOptions OPTIONS = new("scribeworks", "ScribeWorks", "SCRIBEWORKS_BACKUP_")
    {
        FilesName = "recordings",
        MeterName = METER_NAME,
    };

    // The package's UseSqlite and UsePostgres choose at registration, before the settings are final, so the database and the
    // lock are registered here and choose when they are first used.
    public static IServiceCollection AddScribeWorksBackups(this IServiceCollection services)
    {
        services.AddSingleton<SignInKeysFolder>();
        services.AddSingleton<IBackupDatabase, AppBackupDatabase>();
        services.AddSingleton<IBackupLock>(CreateLock);
        services.AddBackups(OPTIONS)
            .UseConfigReader<BackupConfigReader>()
            .UseInProcessRuns<BackupRunStore>()
            .UseFiles<RecordingAudioSource>()
            .AddFolder(provider => provider.GetRequiredService<SignInKeysFolder>().Folder);
        return services;
    }

    private static IBackupLock CreateLock(IServiceProvider provider)
    {
        var configuration = provider.GetRequiredService<IConfiguration>();
        return DatabaseProviders.UsesPostgres(configuration)
            ? new PostgresBackupLock(() => configuration[DatabaseProviders.ConnectionSetting]!, provider.GetRequiredService<TimeProvider>())
            : new InProcessBackupLock();
    }
}
