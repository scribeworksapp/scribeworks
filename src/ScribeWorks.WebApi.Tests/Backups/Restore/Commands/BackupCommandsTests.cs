using System.Diagnostics;
using System.Text;
using ScribeWorks.WebApi.Features.Backups.Restore;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Tests.Backups.Copying.Audio;
using ScribeWorks.WebApi.Tests.Backups.Support;
using ShipLean.Backups;

namespace ScribeWorks.WebApi.Tests.Backups.Restore.Commands;

// The commands as the image runs them: the server's own program, with environment variables as its only settings.
[TestFixture]
public class BackupCommandsTests
{
    private const string WRONG_PASSPHRASE = "not the passphrase at all";

    private static readonly byte[] AUDIO = Encoding.ASCII.GetBytes("audio that has to come back");

    [TestCase("decrypt-backup")]
    [TestCase("restore-blobs")]
    public void Handles_WhenTheWordIsARestoreVerb_ShouldBeTrue(string verb)
    {
        BackupCommands.Handles([verb, "--in", "x"]).ShouldBeTrue();
    }

    [TestCase]
    [TestCase("serve")]
    [TestCase("decrypt")]
    [TestCase("--urls", "http://127.0.0.1:0")]
    [TestCase("--in", "restore-blobs")]
    public void Handles_WhenTheFirstWordIsNoRestoreVerb_ShouldBeFalse(params string[] args)
    {
        BackupCommands.Handles(args).ShouldBeFalse();
    }

    [Test]
    public async Task Commands_WhenTheBackupIsDownloaded_ShouldGiveTheDatabaseAndTheAudioBack()
    {
        using var host = await BackupsTestHost.StartAsync();
        await BackupAudioSwitch.SetAsync(host.Services, includeAudio: true);
        var id = await RecordingUploads.AddAsync(host.Client, AUDIO);
        var run = await host.RunAsync();
        var work = Path.GetDirectoryName(host.DbPath)!;
        // With a folder beside the database (the SQLite sign-in keys) a run stores an archive, otherwise the bare copy.
        var isArchive = run.DatabaseObjectKey!.EndsWith(".tar.slbk", StringComparison.Ordinal);
        var decryptedFile = Path.Combine(work, isArchive ? "backup.tar" : "database.dump");
        var audio = Path.Combine(work, "restored");
        var environment = new Dictionary<string, string>
        {
            ["SCRIBEWORKS_BACKUP_PASSPHRASE"] = BackupsTestHost.PASSPHRASE,
            [FileBlobStore.BLOB_PATH_SETTING] = audio,
        };

        var decrypted = await RunProgramAsync(
            environment, "decrypt-backup", "--in", Path.Combine(host.DestinationFolder, run.DatabaseObjectKey), "--out", decryptedFile);
        var restored = await RunProgramAsync(environment, "restore-blobs", "--in", host.DestinationFolder);

        decrypted.Code.ShouldBe(0, decrypted.Error);
        var database = isArchive ? await DatabaseInArchiveAsync(decryptedFile) : await File.ReadAllBytesAsync(decryptedFile);
        Encoding.ASCII.GetString(database).ShouldBe("PGDMP-FAKE");
        restored.Code.ShouldBe(0, restored.Error);
        (await File.ReadAllBytesAsync(Path.Combine(audio, id.ToString("N")))).ShouldBe(AUDIO);
    }

    // The package prints a line that names the file and what is wrong, then one line of advice.
    [Test]
    public async Task DecryptBackup_WhenThePassphraseIsWrong_ShouldNameTheFileAndFail()
    {
        using var host = await BackupsTestHost.StartAsync();
        var run = await host.RunAsync();
        var source = Path.Combine(host.DestinationFolder, run.DatabaseObjectKey!);
        var target = Path.Combine(Path.GetDirectoryName(host.DbPath)!, "database.dump");

        var result = await RunProgramAsync(
            new() { ["SCRIBEWORKS_BACKUP_PASSPHRASE"] = WRONG_PASSPHRASE }, "decrypt-backup", "--in", source, "--out", target);

        result.Code.ShouldBe(1);
        var lines = result.Error.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        lines.Length.ShouldBe(2, result.Error);
        lines.Where(line => line.Contains(source, StringComparison.Ordinal)).ShouldHaveSingleItem();
        result.Error.ShouldNotContain(WRONG_PASSPHRASE);
        result.Output.ShouldBeEmpty();
        File.Exists(target).ShouldBeFalse();
    }

    private static async Task<byte[]> DatabaseInArchiveAsync(string path)
    {
        await using var archive = File.OpenRead(path);
        var databases = new List<byte[]>();
        await foreach (var entry in new BackupArchiveReader(archive).ReadAsync())
        {
            if (entry.Name.StartsWith(BackupArchiveWriter.DatabaseName, StringComparison.Ordinal))
            {
                using var content = new MemoryStream();
                await entry.Content.CopyToAsync(content);
                databases.Add(content.ToArray());
            }
        }

        return databases.ShouldHaveSingleItem();
    }

    private static async Task<(int Code, string Output, string Error)> RunProgramAsync(
        Dictionary<string, string> environment, params string[] args)
    {
        var start = new ProcessStartInfo("dotnet", [typeof(ApiMarker).Assembly.Location, .. args])
        {
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
        foreach (var name in start.Environment.Keys.Where(name => name.StartsWith("SCRIBEWORKS_", StringComparison.Ordinal)).ToList())
        {
            start.Environment.Remove(name);
        }

        foreach (var (name, value) in environment)
        {
            start.Environment[name] = value;
        }

        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        using var process = Process.Start(start)!;
        process.StandardInput.Close();
        var output = process.StandardOutput.ReadToEndAsync(deadline.Token);
        var error = process.StandardError.ReadToEndAsync(deadline.Token);
        try
        {
            await process.WaitForExitAsync(deadline.Token);
            return (process.ExitCode, await output, await error);
        }
        finally
        {
            if (!process.HasExited)
            {
                process.Kill(entireProcessTree: true);
            }
        }
    }
}
