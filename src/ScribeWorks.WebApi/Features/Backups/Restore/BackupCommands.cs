namespace ScribeWorks.WebApi.Features.Backups.Restore;

// The restore commands of the server's own program. Program.cs asks before it builds the server, so a restore never
// starts the app.
// TODO: a placeholder that takes no arguments. Replace it with the package's restore verbs.
public static class BackupCommands
{
    public static bool Handles(string[] args) => false;

    public static Task<int> RunAsync(string[] args) => throw new NotSupportedException("The restore commands aren't built yet.");
}
