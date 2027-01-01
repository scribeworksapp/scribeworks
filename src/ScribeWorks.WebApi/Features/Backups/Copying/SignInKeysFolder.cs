using ShipLean.Backups;

namespace ScribeWorks.WebApi.Features.Backups.Copying;

// The folder of sign-in keys that goes into the archive, asked for once. Null leaves it out.
// TODO: a placeholder that never names one. Replace it with the keys folder beside the SQLite database.
public sealed class SignInKeysFolder
{
    public BackupFolder? Folder { get; }
}
