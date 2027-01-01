using System.Globalization;
using ScribeWorks.WebApi.Features.Backups.Contracts;
using ScribeWorks.WebApi.Features.Recordings;
using ShipLean.Backups;

namespace ScribeWorks.WebApi.Features.Backups.Admin;

// A run of the log as a row of the page.
public static class BackupHistory
{
    public static BackupRunView Row(BackupRun run, bool lockHeld, bool audioInS3)
    {
        var stopped = run.State == BackupRunState.Running && !lockHeld;
        var (state, label) = run switch
        {
            _ when stopped => ("failed", "Failed"),
            { State: BackupRunState.Running } => ("running", "Running"),
            { State: BackupRunState.Failed } => ("failed", "Failed"),
            { PrunedAt: not null } => ("removed", "Removed"),
            _ => ("succeeded", "Succeeded"),
        };
        return new BackupRunView(
            run.Id,
            BackupLabels.At(run.StartedAt),
            By(run),
            state,
            label,
            run.FinishedAt is { } finished ? BackupLabels.Took(finished - run.StartedAt) : BackupLabels.NONE,
            run.DatabaseBytes is { } bytes ? RecordingLabels.Size(bytes) : BackupLabels.NONE,
            Audio(run, audioInS3),
            run.PassphraseGeneration.ToString(CultureInfo.InvariantCulture),
            stopped ? BackupLabels.STOPPED_RUN : Note(run));
    }

    public static string By(BackupRun run) =>
        run.Trigger == BackupTriggerKind.Scheduled ? "Scheduled" : run.RequestedBy ?? BackupLabels.NONE;

    // A run that copied nothing on a server with audio in S3 had no audio to speak of.
    private static string Audio(BackupRun run, bool audioInS3) =>
        run.FilesCopied is { } files && (files > 0 || !audioInS3)
            ? $"{BackupLabels.Count(files, "file")}, {RecordingLabels.Size(run.FilesBytes ?? 0)}"
            : BackupLabels.NONE;

    private static string? Note(BackupRun run) => run switch
    {
        { State: BackupRunState.Running } => null,
        { State: BackupRunState.Failed } => run.Error,
        { PrunedAt: not null } => "Removed to make room for newer backups.",
        _ => Succeeded(run),
    };

    // The object's file name, after a word about recordings whose audio was missing.
    private static string? Succeeded(BackupRun run)
    {
        var file = run.DatabaseObjectKey?.Split('/')[^1];
        return run.FilesMissing is > 0 and var missing
            ? $"{BackupLabels.Count(missing, "recording")} had no audio file on the server. {file}"
            : file;
    }
}
