namespace ScribeWorks.WebApi.Tests.Backups.Support;

// The parts of a backup a BackupsTestHost leaves as the app registers them. Every other part is the package's double.
[Flags]
public enum BackupParts
{
    None = 0,
    RunStore = 1,
    ConfigReader = 2,
    Database = 4,
    All = RunStore | ConfigReader | Database,
}
