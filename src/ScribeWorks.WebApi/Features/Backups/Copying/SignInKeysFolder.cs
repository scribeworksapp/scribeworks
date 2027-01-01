using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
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

    private const string SHARED_RING =
        $"{VoicePrints.KEYS_DIR_SETTING} shares a key with sign-in, so this backup would hold a voice print key. "
        + "Set it to a new, empty folder of its own. People then need to make their voice profile again.";

    private readonly Lock _lock = new();

    private string? _staging;

    // The staging folder is there from the first read, so a run finds it even when nothing has refreshed it.
    // A folder that can't be made is not an error here, where it could only be an unexpected one. Refresh says why.
    public BackupFolder? Folder => DatabaseProviders.UsesPostgres(configuration) ? null : new BackupFolder(NAME, Staging().Path);

    // Makes the staging folder hold a link to every key there is now. Keys rotate, so each copy of the database asks for this.
    public void Refresh()
    {
        if (DatabaseProviders.UsesPostgres(configuration))
        {
            return;
        }

        var (staging, failure) = Staging();
        if (failure is not null)
        {
            throw new DatabaseCopyException(failure);
        }

        foreach (var link in Directory.EnumerateFiles(staging).ToList())
        {
            File.Delete(link);
        }

        var dbPath = configuration[DataProtectionSetup.DB_PATH_SETTING] ?? DataProtectionSetup.DEFAULT_DB_PATH;
        var keys = Path.GetFullPath(DataProtectionSetup.KeysFolderOf(dbPath));
        var voiceKeys = configuration[VoicePrints.KEYS_DIR_SETTING];

        // The top folder only, and only the keys: the key store also makes short-lived .tmp files there.
        foreach (var key in Directory.EnumerateFiles(keys, KEY_FILES, SearchOption.TopDirectoryOnly))
        {
            var name = Path.GetFileName(key);

            // Key file names are unique, so the same name there is the same key, whatever path, link or mount leads to it.
            // The sub-folder first: its advice is the only one that ends a copy left in it. It is looked at also when the
            // setting names another folder, because a copy may still be there. The server keeps a deleted key in memory,
            // so the advice is to stop it first.
            var voiceFolder = Path.Combine(keys, VoicePrints.SQLITE_SUBFOLDER);
            if (File.Exists(Path.Combine(voiceFolder, name)))
            {
                throw new DatabaseCopyException(
                    $"The folder {voiceFolder} holds a copy of the sign-in key {name}, so this backup "
                    + "would hold a voice print key. Stop the server, delete that copy and start the server again. "
                    + "Then people whose voice profile no longer works need to make it again.");
            }

            if (!string.IsNullOrWhiteSpace(voiceKeys) && File.Exists(Path.Combine(voiceKeys, name)))
            {
                throw new DatabaseCopyException(SHARED_RING);
            }

            File.CreateSymbolicLink(Path.Combine(staging, name), key);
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

    // One for the life of the process, made again if something cleared the temporary folder. The folder set in
    // SCRIBEWORKS_BACKUP_TEMP is never made here: with its drive not mounted, copies would land on the local disk.
    private (string Path, string? Failure) Staging()
    {
        lock (_lock)
        {
            var setting = $"{BackupsSetup.OPTIONS.SettingsPrefix}TEMP";
            var configured = configuration[setting];
            var isSet = !string.IsNullOrWhiteSpace(configured);
            var temp = isSet ? configured! : Path.GetTempPath();
            _staging ??= Path.GetFullPath(Path.Combine(temp, $"{BackupsSetup.OPTIONS.Product}-keys-{Guid.NewGuid():N}"));
            if (isSet && !Directory.Exists(temp))
            {
                return (_staging, $"{setting} names a folder that isn't there: {temp}. Create it, or check that its drive is mounted.");
            }

            try
            {
                if (OperatingSystem.IsWindows())
                {
                    Directory.CreateDirectory(_staging);
                }
                else
                {
                    Directory.CreateDirectory(_staging, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
                }
            }
            catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
            {
                return (_staging, $"The temporary folder for the sign-in keys can't be made: {exception.Message} "
                    + $"Set {setting} to a folder the server can write to.");
            }

            return (_staging, null);
        }
    }
}
