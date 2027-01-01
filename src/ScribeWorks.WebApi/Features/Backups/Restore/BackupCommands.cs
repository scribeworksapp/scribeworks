using ShipLean.Backups;
using ShipLean.Backups.Cli;

namespace ScribeWorks.WebApi.Features.Backups.Restore;

// The restore commands of the server's own program. Program.cs asks before it builds the server, so a restore never
// starts the app, and environment variables are the only settings they read.
public static class BackupCommands
{
    private const string TARGET_SETTINGS = "SCRIBEWORKS_BLOB_*";

    public static bool Handles(string[] args) => args is [var verb, ..] && BackupCli.Handles(verb);

    public static Task<int> RunAsync(string[] args) => BackupCli.RunAsync(
        args,
        Console.In,
        Console.Out,
        Console.Error,
        new ConfigurationBuilder().AddEnvironmentVariables().Build(),
        new BackupCliOptions(
            BackupsSetup.OPTIONS,
            configuration => new RecordingAudioTarget(configuration),
            TARGET_SETTINGS,
            FileCopyMode.OneObjectPerFile));
}
