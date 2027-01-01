using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ShipLean.Backups;

namespace ScribeWorks.WebApi.Features.Backups.Copying;

// The folder of sign-in keys that goes into the archive, asked for once. Null leaves it out, as on Postgres, where the keys
// are in the database.
// The package copies a folder with everything under it, and the voice-print keys are in a sub-folder of the sign-in keys. So
// the archive gets a private folder of its own instead, holding one link to each sign-in key: no key is written twice.
public sealed class SignInKeysFolder(IConfiguration configuration) : IDisposable
{
    private const string NAME = "keys";

    private const string KEY_FILES = "*.xml";

    private readonly Lock _lock = new();

    private string? _staging;

    // The staging folder is there from the first read, so a run finds it even when nothing has refreshed it.
    public BackupFolder? Folder => DatabaseProviders.UsesPostgres(configuration) ? null : new BackupFolder(NAME, Staging());

    // Makes the staging folder hold a link to every key there is now. Keys rotate, so each copy of the database asks for this.
    public void Refresh()
    {
        if (DatabaseProviders.UsesPostgres(configuration))
        {
            return;
        }

        var staging = Staging();
        foreach (var link in Directory.EnumerateFiles(staging).ToList())
        {
            File.Delete(link);
        }

        var dbPath = configuration[DataProtectionSetup.DB_PATH_SETTING] ?? DataProtectionSetup.DEFAULT_DB_PATH;
        var keys = Path.GetFullPath(DataProtectionSetup.KeysFolderOf(dbPath));

        // The top folder only, and only the keys: the key store also makes short-lived .tmp files there.
        foreach (var key in Directory.EnumerateFiles(keys, KEY_FILES, SearchOption.TopDirectoryOnly))
        {
            File.CreateSymbolicLink(Path.Combine(staging, Path.GetFileName(key)), key);
        }
    }

    // Removes the links, never the keys they point at.
    public void Dispose()
    {
        if (_staging is not null && Directory.Exists(_staging))
        {
            Directory.Delete(_staging, recursive: true);
        }
    }

    // One for the life of the process, made again if something cleared the temporary folder.
    private string Staging()
    {
        lock (_lock)
        {
            if (_staging is null)
            {
                var configured = configuration[$"{BackupsSetup.OPTIONS.SettingsPrefix}TEMP"];
                var temp = string.IsNullOrWhiteSpace(configured) ? Path.GetTempPath() : configured;
                _staging = Path.GetFullPath(Path.Combine(temp, $"{BackupsSetup.OPTIONS.Product}-keys-{Guid.NewGuid():N}"));
            }

            if (OperatingSystem.IsWindows())
            {
                Directory.CreateDirectory(_staging);
            }
            else
            {
                Directory.CreateDirectory(_staging, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
            }

            return _staging;
        }
    }
}
